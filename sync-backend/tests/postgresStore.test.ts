import { describe, expect, it } from "vitest";
import { buildApp } from "../src/app";
import { testConfig } from "../src/config";
import {
  PostgresCaseStore,
  rowToDoctorContactEnvelope,
  rowToLabWorkLogEnvelope,
  rowToOperationalAssetEnvelope,
  rowToPatientEnvelope,
  rowToTaskItemEnvelope,
  type QueryablePool
} from "../src/db/postgres";
import { MemoryCaseStore } from "../src/db/memoryStore";
import { syntheticSeedCases } from "../src/db/seedData";
import type { LabWorkLogEnvelope } from "../src/validation/labWorkLog";
import type { DoctorContactEnvelope } from "../src/validation/doctorContact";
import type { PendingReviewBatch } from "../src/validation/pendingReview";
import type { PatientEnvelope } from "../src/validation/patient";
import type { TaskItemEnvelope } from "../src/validation/taskItem";
import type { OperationalAssetEnvelope } from "../src/validation/operationalAsset";
import type { CaseArchiveTransition, DeviceRecordConflict, DeviceRecordEnvelope, DeviceRecordPushStore } from "../src/db/types";
import { pushActor, pushCases } from "./fixtures/deviceRecordPush";
import type { AuditEvent, CDLCaseSyncEnvelope, IPhoneDashboardCounts, StoredIPhoneDashboardSnapshot } from "../src/types";

class CapturingPool implements QueryablePool {
  readonly queries: { text: string; values?: unknown[] }[] = [];

  async query(text: string, values?: unknown[]): Promise<{ rows: Record<string, unknown>[] }> {
    this.queries.push({ text, values });
    return { rows: [] };
  }

  async end(): Promise<void> {}
}

class ScriptedPool implements QueryablePool {
  readonly queries: { text: string; values?: unknown[] }[] = [];

  constructor(private readonly results: Record<string, unknown>[][]) {}

  async query(text: string, values?: unknown[]): Promise<{ rows: Record<string, unknown>[] }> {
    this.queries.push({ text, values });
    return { rows: this.results.shift() ?? [] };
  }

  async end(): Promise<void> {}
}

function uuid(number: number): string {
  return `00000000-0000-0000-0000-${number.toString().padStart(12, "0")}`;
}

function iso(minutes: number): string {
  return new Date(Date.UTC(2026, 5, 8, 13, minutes, 0)).toISOString();
}

function dashboardCounts(overdueCases = 1): IPhoneDashboardCounts {
  return {
    patients: 3,
    openTasks: 2,
    dueTodayTasks: 1,
    casesOpen: 4,
    overdueCases,
    reviewQueue: 0,
    inHouseLab: 1,
    overdueLab: 0,
    reports: 2,
    equipmentDue: 0,
    equipmentDueSoon: 1,
    assetDataMissing: 0
  };
}

function dashboardSnapshotRow(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    source: "iphone_dashboard",
    schema_version: 2,
    captured_at: iso(20),
    device_id: "synthetic-iphone",
    counts: dashboardCounts(),
    overdue_details: {
      policyVersion: "ios_cdl_turnaround_v1",
      timeZone: "America/Chicago",
      caseStableIds: ["00000000-0000-4000-8000-000000000001"]
    },
    updated_at: iso(21),
    updated_by_actor_id: "synthetic-actor",
    ...overrides
  };
}

function labEnvelope(overrides: Partial<LabWorkLogEnvelope> = {}): LabWorkLogEnvelope {
  const id = uuid(1);
  return {
    contractVersion: 1,
    recordType: "labWorkLog",
    record: {
      id,
      source: "inHouseLab",
      status: "inProgress",
      doctorName: "Synthetic Doctor",
      patientDisplayKey: "SYNTHETIC, S0000",
      taskTypeKeys: ["customTray", "pourUpCase"],
      primaryTaskTypeKey: "customTray",
      workUnitCount: 1,
      batchWorkCount: 2,
      receivedAt: iso(0),
      dueAt: iso(60),
      startedAt: iso(1),
      pausedAt: null,
      completedAt: null,
      pausedDurationSeconds: 0,
      pauseIntervals: [],
      activeTaskStepKey: "pourUpCase",
      activeTaskStepStartedAt: iso(5),
      autoResumeAt: null,
      taskStepTimings: [{ taskKey: "customTray", completedAt: iso(20), durationMinutes: 15 }],
      linkedCDLCaseNumber: "SYN-CDL-1",
      createdByTech: "Synthetic Tech",
      completedByTech: null,
      createdAt: iso(0),
      updatedAt: iso(10),
      isArchived: false
    },
    sync: {
      stableId: id,
      syncVersion: 2,
      createdAt: iso(0),
      updatedAt: iso(10),
      deletedAt: null,
      lastSyncedAt: null,
      baseSyncVersion: 1,
      updateSource: "iphone",
      sourceDeviceId: "synthetic-device",
      updatedByUserId: null,
      conflict: null
    },
    ...overrides
  };
}

function labRow(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  const envelope = labEnvelope();
  return {
    stable_id: envelope.sync.stableId,
    status: envelope.record.status,
    doctor_name: envelope.record.doctorName,
    patient_display_key: envelope.record.patientDisplayKey,
    task_type_keys: envelope.record.taskTypeKeys,
    primary_task_type_key: envelope.record.primaryTaskTypeKey,
    work_unit_count: envelope.record.workUnitCount,
    batch_work_count: envelope.record.batchWorkCount,
    received_at: envelope.record.receivedAt,
    due_at: envelope.record.dueAt,
    started_at: envelope.record.startedAt,
    paused_at: envelope.record.pausedAt,
    completed_at: envelope.record.completedAt,
    paused_duration_seconds: envelope.record.pausedDurationSeconds,
    pause_intervals: JSON.stringify(envelope.record.pauseIntervals),
    active_task_step_key: envelope.record.activeTaskStepKey,
    active_task_step_started_at: envelope.record.activeTaskStepStartedAt,
    auto_resume_at: envelope.record.autoResumeAt,
    task_step_timings: JSON.stringify(envelope.record.taskStepTimings),
    linked_cdl_case_number: envelope.record.linkedCDLCaseNumber,
    created_by_tech: envelope.record.createdByTech,
    completed_by_tech: envelope.record.completedByTech,
    created_at: envelope.record.createdAt,
    updated_at: envelope.record.updatedAt,
    is_archived: envelope.record.isArchived,
    deleted_at: envelope.sync.deletedAt,
    last_synced_at: envelope.sync.lastSyncedAt,
    sync_version: envelope.sync.syncVersion,
    base_sync_version: envelope.sync.baseSyncVersion,
    update_source: envelope.sync.updateSource,
    source_device_id: envelope.sync.sourceDeviceId,
    updated_by_user_id: envelope.sync.updatedByUserId,
    conflict_metadata: envelope.sync.conflict,
    ...overrides
  };
}

describe("PostgresCaseStore compare-and-swap writes", () => {
  it("uses sync_version in the update predicate and reports no row when stale", async () => {
    const pool = new CapturingPool();
    const store = new PostgresCaseStore("postgres://synthetic.invalid/synthetic", pool);

    const result = await store.saveCase(syntheticSeedCases[0], { expectedSyncVersion: 1 });

    expect(result).toBeNull();
    expect(pool.queries).toHaveLength(1);
    expect(pool.queries[0].text).toContain("UPDATE cdl_cases SET");
    expect(pool.queries[0].text).toContain("WHERE stable_id = $1 AND sync_version = $40");
    expect(pool.queries[0].values?.[39]).toBe(1);
  });

  it("does not overwrite an existing row on create unless an idempotent seed upsert is explicit", async () => {
    const pool = new CapturingPool();
    const store = new PostgresCaseStore("postgres://synthetic.invalid/synthetic", pool);

    await store.saveCase(syntheticSeedCases[0]);
    await store.saveCase(syntheticSeedCases[0], { allowIdempotentUpsert: true });

    expect(pool.queries[0].text).toContain("ON CONFLICT (stable_id) DO NOTHING");
    expect(pool.queries[1].text).toContain("ON CONFLICT (stable_id) DO UPDATE SET");
  });

  it("maps lab work log rows to the approved envelope without excluded fields", () => {
    const conflict = {
      code: "sync_conflict" as const,
      conflictingFields: ["status"],
      serverSyncVersion: 4,
      clientBaseSyncVersion: 2,
      resolutionRequired: true as const
    };
    const pauseIntervals = [{ startedAt: iso(2), endedAt: iso(4) }];
    const envelope = rowToLabWorkLogEnvelope(labRow({
      conflict_metadata: JSON.stringify(conflict),
      pause_intervals: JSON.stringify(pauseIntervals)
    }));
    const record = envelope.record as Record<string, unknown>;

    expect(envelope.recordType).toBe("labWorkLog");
    expect(envelope.record.source).toBe("inHouseLab");
    expect(envelope.record.taskTypeKeys).toEqual(["customTray", "pourUpCase"]);
    expect(envelope.record.pauseIntervals).toEqual(pauseIntervals);
    expect(envelope.record.taskStepTimings).toEqual([{ taskKey: "customTray", completedAt: iso(20), durationMinutes: 15 }]);
    expect(envelope.sync.stableId).toBe(envelope.record.id);
    expect(envelope.sync.syncVersion).toBe(2);
    expect(envelope.sync.conflict).toEqual(conflict);
    expect(record.instructionNote).toBeUndefined();
    expect(record.cardPhotoRelativePath).toBeUndefined();
  });

  it("uses sync_version in lab work log update predicates and reports no row when stale", async () => {
    const pool = new CapturingPool();
    const store = new PostgresCaseStore("postgres://synthetic.invalid/synthetic", pool);

    const result = await store.saveLabWorkLog(labEnvelope(), { expectedSyncVersion: 1 });

    expect(result).toBeNull();
    expect(pool.queries).toHaveLength(1);
    expect(pool.queries[0].text).toContain("UPDATE lab_work_logs SET");
    expect(pool.queries[0].text).toContain("WHERE stable_id = $1 AND sync_version = $34");
    expect(pool.queries[0].values?.[33]).toBe(1);
    expect(pool.queries[0].values?.[32]).toBeNull();
  });

  it("does not overwrite an existing lab work log row on create unless idempotent upsert is explicit", async () => {
    const pool = new CapturingPool();
    const store = new PostgresCaseStore("postgres://synthetic.invalid/synthetic", pool);

    await store.saveLabWorkLog(labEnvelope());
    await store.saveLabWorkLog(labEnvelope(), { allowIdempotentUpsert: true });

    expect(pool.queries[0].text).toContain("INSERT INTO lab_work_logs");
    expect(pool.queries[0].text).toContain("ON CONFLICT (stable_id) DO NOTHING");
    expect(pool.queries[1].text).toContain("ON CONFLICT (stable_id) DO UPDATE SET");
  });

  it("keeps lab work log Postgres writes limited to approved projection fields", async () => {
    const pool = new CapturingPool();
    const store = new PostgresCaseStore("postgres://synthetic.invalid/synthetic", pool);

    await store.saveLabWorkLog(labEnvelope(), { allowIdempotentUpsert: true });

    const queryText = pool.queries[0].text.toLowerCase();
    for (const excluded of [
      "instruction_note",
      "card_photo_relative_path",
      "patient_record_id",
      "pause_interval_records",
      "task_step_timing_records",
      "raw_scan_text",
      "ocr",
      "image",
      "backup_json",
      "metadata_json"
    ]) {
      expect(queryText).not.toContain(excluded);
    }
  });

  it("can query lab work logs changed after an opaque cursor boundary", async () => {
    const pool = new CapturingPool();
    const store = new PostgresCaseStore("postgres://synthetic.invalid/synthetic", pool);

    await store.getLabWorkLog(uuid(1));
    await store.labWorkLogsSince(iso(30));

    expect(pool.queries[0].text).toContain("SELECT stable_id, status");
    expect(pool.queries[0].text).toContain("FROM lab_work_logs");
    expect(pool.queries[0].text).not.toContain("SELECT *");
    expect(pool.queries[0].text).toContain("WHERE stable_id = $1");
    expect(pool.queries[0].values).toEqual([uuid(1)]);
    expect(pool.queries[1].text).toContain("SELECT stable_id, status");
    expect(pool.queries[1].text).toContain("FROM lab_work_logs");
    expect(pool.queries[1].text).not.toContain("SELECT *");
    expect(pool.queries[1].text).toContain("WHERE updated_at > $1 OR deleted_at > $1");
    expect(pool.queries[1].values).toEqual([iso(30)]);
  });
});

describe("PostgresCaseStore iPhone dashboard snapshots", () => {
  it("persists and round-trips authoritative v2 overdue details", async () => {
    const row = dashboardSnapshotRow();
    const pool = new ScriptedPool([[row]]);
    const store = new PostgresCaseStore("postgres://synthetic.invalid/synthetic", pool);
    const snapshot: StoredIPhoneDashboardSnapshot = {
      source: "iphone_dashboard",
      schemaVersion: 2,
      capturedAt: iso(20),
      deviceId: "synthetic-iphone",
      counts: dashboardCounts(),
      overdue: {
        policyVersion: "ios_cdl_turnaround_v1",
        timeZone: "America/Chicago",
        caseStableIds: ["00000000-0000-4000-8000-000000000001"]
      },
      updatedAt: iso(21),
      updatedByActorId: "synthetic-actor"
    };

    const saved = await store.saveIPhoneDashboardSnapshot(snapshot);

    expect(saved).toEqual(snapshot);
    expect(pool.queries).toHaveLength(1);
    expect(pool.queries[0].text).toContain("overdue_details");
    expect(pool.queries[0].text).toContain("iphone_dashboard_snapshots.schema_version < EXCLUDED.schema_version");
    expect(pool.queries[0].text).toContain("iphone_dashboard_snapshots.captured_at <= EXCLUDED.captured_at");
    expect(pool.queries[0].values?.[5]).toBe(JSON.stringify(snapshot.overdue));
  });

  it("returns the current v2 row when an older v1 write loses the atomic upsert", async () => {
    const currentRow = dashboardSnapshotRow();
    const pool = new ScriptedPool([[], [currentRow]]);
    const store = new PostgresCaseStore("postgres://synthetic.invalid/synthetic", pool);
    const staleV1: StoredIPhoneDashboardSnapshot = {
      source: "iphone_dashboard",
      schemaVersion: 1,
      capturedAt: iso(30),
      deviceId: "old-client",
      counts: dashboardCounts(48),
      updatedAt: iso(31),
      updatedByActorId: "synthetic-actor"
    };

    const saved = await store.saveIPhoneDashboardSnapshot(staleV1);

    expect(saved.schemaVersion).toBe(2);
    expect(saved).toHaveProperty("overdue.caseStableIds", ["00000000-0000-4000-8000-000000000001"]);
    expect(pool.queries).toHaveLength(2);
    expect(pool.queries[0].values?.[5]).toBeNull();
    expect(pool.queries[1].text).toContain("SELECT * FROM iphone_dashboard_snapshots WHERE id = true");
  });

  it("keeps legacy v1 reads free of a misleading overdue field", async () => {
    const pool = new ScriptedPool([[
      dashboardSnapshotRow({
        schema_version: 1,
        counts: dashboardCounts(8),
        overdue_details: null
      })
    ]]);
    const store = new PostgresCaseStore("postgres://synthetic.invalid/synthetic", pool);

    const snapshot = await store.getIPhoneDashboardSnapshot();

    expect(snapshot?.schemaVersion).toBe(1);
    expect(snapshot).not.toHaveProperty("overdue");
  });
});

// ─── Doctor-Contact & Pending-Review store mappers ───────────────────────────

function doctorContactEnvelope(overrides: Partial<DoctorContactEnvelope> = {}): DoctorContactEnvelope {
  const id = uuid(10);
  return {
    contractVersion: 1,
    recordType: "doctorContact",
    record: {
      id,
      doctorDisplayName: "Dr Synthetic",
      emailTo: "synthetic@example.invalid",
      emailCC: null,
      sendDailyReport: true,
      preferredTimezone: "America/Chicago",
      createdAt: iso(0),
      updatedAt: iso(5)
    },
    sync: {
      stableId: id,
      syncVersion: 1,
      createdAt: iso(0),
      updatedAt: iso(5),
      deletedAt: null,
      lastSyncedAt: null,
      baseSyncVersion: null,
      updateSource: "iphone",
      sourceDeviceId: "synthetic-device",
      updatedByUserId: null,
      conflict: null
    },
    ...overrides
  };
}

function doctorContactRow(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  const env = doctorContactEnvelope();
  return {
    stable_id: env.sync.stableId,
    contract_version: 1,
    record_type: "doctorContact",
    doctor_display_name: env.record.doctorDisplayName,
    email_to: env.record.emailTo,
    email_cc: env.record.emailCC,
    send_daily_report: env.record.sendDailyReport,
    preferred_timezone: env.record.preferredTimezone,
    created_at: env.record.createdAt,
    updated_at: env.record.updatedAt,
    deleted_at: env.sync.deletedAt,
    last_synced_at: env.sync.lastSyncedAt,
    sync_version: env.sync.syncVersion,
    base_sync_version: env.sync.baseSyncVersion,
    update_source: env.sync.updateSource,
    source_device_id: env.sync.sourceDeviceId,
    updated_by_user_id: env.sync.updatedByUserId,
    conflict_metadata: env.sync.conflict,
    ...overrides
  };
}

function pendingReviewBatch(deviceId: string): PendingReviewBatch {
  return {
    contractVersion: 1,
    recordType: "pendingReviewProjection",
    deviceId,
    capturedAt: iso(20),
    items: [
      {
        stableId: uuid(20),
        conflictingFields: ["status", "priority"],
        serverSyncVersion: 3,
        clientBaseSyncVersion: 2,
        reason: "local_changes_pending",
        detectedAt: iso(18),
        deviceId
      },
      {
        stableId: uuid(21),
        conflictingFields: [],
        serverSyncVersion: null,
        clientBaseSyncVersion: null,
        reason: "local_record_not_tracked",
        detectedAt: null,
        deviceId
      }
    ]
  };
}

describe("PostgresCaseStore doctor-contact store seam", () => {
  it("upsertDoctorContact writes all record and sync columns including doctor_display_name", async () => {
    const pool = new CapturingPool();
    const store = new PostgresCaseStore("postgres://synthetic.invalid/synthetic", pool);
    const env = doctorContactEnvelope();

    await store.upsertDoctorContact(env);

    expect(pool.queries).toHaveLength(1);
    const { text, values } = pool.queries[0];
    expect(text).toContain("INSERT INTO doctor_contacts");
    expect(text).toContain("ON CONFLICT (stable_id) DO UPDATE SET");
    expect(text).toContain("doctor_display_name");
    expect(text).toContain("RETURNING");
    // stable_id is $1, doctor_display_name is $2
    expect(values?.[0]).toBe(env.sync.stableId);
    expect(values?.[1]).toBe("Dr Synthetic");
    expect(values?.[2]).toBe("synthetic@example.invalid");
  });

  it("rowToDoctorContactEnvelope round-trips a doctor_contacts row back to an envelope", () => {
    const row = doctorContactRow();
    const env = rowToDoctorContactEnvelope(row);

    expect(env.recordType).toBe("doctorContact");
    expect(env.contractVersion).toBe(1);
    expect(env.record.doctorDisplayName).toBe("Dr Synthetic");
    expect(env.record.emailTo).toBe("synthetic@example.invalid");
    expect(env.record.emailCC).toBeNull();
    expect(env.record.sendDailyReport).toBe(true);
    expect(env.record.preferredTimezone).toBe("America/Chicago");
    expect(env.sync.stableId).toBe(env.record.id);
    expect(env.sync.syncVersion).toBe(1);
    expect(env.sync.updateSource).toBe("iphone");
    expect(env.sync.conflict).toBeNull();
  });

  it("rowToDoctorContactEnvelope round-trips a conflict object from a JSON string", () => {
    const conflict = {
      code: "sync_conflict" as const,
      conflictingFields: ["emailTo"],
      serverSyncVersion: 4,
      clientBaseSyncVersion: 3,
      resolutionRequired: true as const
    };
    const row = doctorContactRow({ conflict_metadata: JSON.stringify(conflict) });
    const env = rowToDoctorContactEnvelope(row);

    expect(env.sync.conflict).toEqual(conflict);
  });

  it("listDoctorContacts uses the correct column list and deleted_at filter", async () => {
    const pool = new CapturingPool();
    const store = new PostgresCaseStore("postgres://synthetic.invalid/synthetic", pool);

    await store.listDoctorContacts();
    await store.listDoctorContacts(true);

    expect(pool.queries[0].text).toContain("FROM doctor_contacts");
    expect(pool.queries[0].text).toContain("deleted_at IS NULL");
    expect(pool.queries[0].text).toContain("ORDER BY updated_at DESC");
    expect(pool.queries[0].text).not.toContain("SELECT *");
    // includeDeleted=true passes true as the parameter
    expect(pool.queries[1].values?.[0]).toBe(true);
  });
});

describe("PostgresCaseStore pending-review store seam", () => {
  it("replaceDeviceProjection issues a DELETE then INSERTs one row per item", async () => {
    const pool = new CapturingPool();
    const store = new PostgresCaseStore("postgres://synthetic.invalid/synthetic", pool);
    const batch = pendingReviewBatch("synthetic-device");

    const projection = await store.replaceDeviceProjection("synthetic-device", batch);

    // 1 DELETE + 2 INSERTs (one per item)
    expect(pool.queries).toHaveLength(3);
    expect(pool.queries[0].text).toContain("DELETE FROM pending_reviews");
    expect(pool.queries[0].text).toContain("WHERE device_id = $1");
    expect(pool.queries[0].values?.[0]).toBe("synthetic-device");
    expect(pool.queries[1].text).toContain("INSERT INTO pending_reviews");
    expect(pool.queries[2].text).toContain("INSERT INTO pending_reviews");
    // Returned projection carries the batch and a storedAt timestamp
    expect(projection.deviceId).toBe("synthetic-device");
    expect(projection.batch).toBe(batch);
    expect(typeof projection.storedAt).toBe("string");
  });

  it("replaceDeviceProjection INSERT includes conflicting_fields param", async () => {
    const pool = new CapturingPool();
    const store = new PostgresCaseStore("postgres://synthetic.invalid/synthetic", pool);
    const batch = pendingReviewBatch("synthetic-device");

    await store.replaceDeviceProjection("synthetic-device", batch);

    const insertQuery = pool.queries[1];
    expect(insertQuery.text).toContain("conflicting_fields");
    // $3 in the INSERT is conflicting_fields
    expect(insertQuery.values?.[2]).toEqual(["status", "priority"]);
  });

  it("listPendingReviewProjections groups rows by device_id into projections", async () => {
    const receivedAt = iso(25);
    const rowsForDeviceA = [
      {
        device_id: "device-A",
        stable_id: uuid(20),
        conflicting_fields: ["status"],
        server_sync_version: 3,
        client_base_sync_version: 2,
        reason: "local_changes_pending",
        detected_at: iso(18),
        received_at: receivedAt
      }
    ];
    const rowsForDeviceB = [
      {
        device_id: "device-B",
        stable_id: uuid(30),
        conflicting_fields: [],
        server_sync_version: null,
        client_base_sync_version: null,
        reason: "local_record_not_tracked",
        detected_at: null,
        received_at: iso(10)
      }
    ];

    class RowReturningPool implements QueryablePool {
      async query(_text: string, _values?: unknown[]): Promise<{ rows: Record<string, unknown>[] }> {
        return { rows: [...rowsForDeviceA, ...rowsForDeviceB] };
      }
      async end(): Promise<void> {}
    }

    const store = new PostgresCaseStore("postgres://synthetic.invalid/synthetic", new RowReturningPool());
    const projections = await store.listPendingReviewProjections();

    expect(projections).toHaveLength(2);
    // device-A has the later storedAt so should be first after sort
    const projA = projections.find((p) => p.deviceId === "device-A");
    const projB = projections.find((p) => p.deviceId === "device-B");
    expect(projA).toBeDefined();
    expect(projB).toBeDefined();
    expect(projA!.batch.items).toHaveLength(1);
    expect(projA!.batch.items[0].stableId).toBe(uuid(20));
    expect(projA!.batch.items[0].conflictingFields).toEqual(["status"]);
    expect(projA!.storedAt).toBe(receivedAt);
    expect(projB!.batch.items).toHaveLength(1);
    expect(projB!.batch.items[0].conflictingFields).toEqual([]);
    expect(projB!.batch.items[0].serverSyncVersion).toBeNull();
  });
});

// ─── PatientStore mappers ─────────────────────────────────────────────────────

function patientEnvelope(overrides: Partial<PatientEnvelope> = {}): PatientEnvelope {
  const id = uuid(50);
  return {
    contractVersion: 1,
    recordType: "patient",
    record: {
      id,
      last4: "0001",
      riskLevel: "medium",
      displayKey: "SYNTHETIC, S0001",
      createdAt: iso(0),
      updatedAt: iso(5)
    },
    sync: {
      stableId: id,
      syncVersion: 1,
      createdAt: iso(0),
      updatedAt: iso(5),
      deletedAt: null,
      lastSyncedAt: null,
      baseSyncVersion: null,
      updateSource: "iphone",
      sourceDeviceId: "synthetic-device",
      updatedByUserId: null,
      conflict: null
    },
    ...overrides
  };
}

function patientRow(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  const env = patientEnvelope();
  return {
    stable_id: env.sync.stableId,
    contract_version: 1,
    record_type: "patient",
    last4: env.record.last4,
    risk_level: env.record.riskLevel,
    display_key: env.record.displayKey,
    created_at: env.record.createdAt,
    updated_at: env.record.updatedAt,
    deleted_at: env.sync.deletedAt,
    last_synced_at: env.sync.lastSyncedAt,
    sync_version: env.sync.syncVersion,
    base_sync_version: env.sync.baseSyncVersion,
    update_source: env.sync.updateSource,
    source_device_id: env.sync.sourceDeviceId,
    updated_by_user_id: env.sync.updatedByUserId,
    conflict_metadata: env.sync.conflict,
    ...overrides
  };
}

describe("PostgresCaseStore patient store seam", () => {
  it("upsertPatient writes all record and sync columns", async () => {
    const pool = new CapturingPool();
    const store = new PostgresCaseStore("postgres://synthetic.invalid/synthetic", pool);
    const env = patientEnvelope();

    await store.upsertPatient(env);

    expect(pool.queries).toHaveLength(1);
    const { text, values } = pool.queries[0];
    expect(text).toContain("INSERT INTO patients");
    expect(text).toContain("ON CONFLICT (stable_id) DO UPDATE SET");
    expect(text).toContain("last4");
    expect(text).toContain("risk_level");
    expect(text).toContain("display_key");
    expect(text).toContain("RETURNING");
    // stable_id is $1, last4 is $2, risk_level is $3, display_key is $4
    expect(values?.[0]).toBe(env.sync.stableId);
    expect(values?.[1]).toBe("0001");
    expect(values?.[2]).toBe("medium");
    expect(values?.[3]).toBe("SYNTHETIC, S0001");
    // All 14 params present
    expect(values).toHaveLength(14);
  });

  it("rowToPatientEnvelope round-trips a patients row back to an envelope", () => {
    const row = patientRow();
    const env = rowToPatientEnvelope(row);

    expect(env.recordType).toBe("patient");
    expect(env.contractVersion).toBe(1);
    expect(env.record.last4).toBe("0001");
    expect(env.record.riskLevel).toBe("medium");
    expect(env.record.displayKey).toBe("SYNTHETIC, S0001");
    expect(env.sync.stableId).toBe(env.record.id);
    expect(env.sync.syncVersion).toBe(1);
    expect(env.sync.updateSource).toBe("iphone");
    expect(env.sync.conflict).toBeNull();
    expect(env.sync.deletedAt).toBeNull();
  });

  it("rowToPatientEnvelope round-trips a conflict object from a JSON string", () => {
    const conflict = {
      code: "sync_conflict" as const,
      conflictingFields: ["riskLevel"],
      serverSyncVersion: 3,
      clientBaseSyncVersion: 2,
      resolutionRequired: true as const
    };
    const row = patientRow({ conflict_metadata: JSON.stringify(conflict) });
    const env = rowToPatientEnvelope(row);

    expect(env.sync.conflict).toEqual(conflict);
  });

  it("listPatients excludes deleted rows by default and includes them when flag is true", async () => {
    const pool = new CapturingPool();
    const store = new PostgresCaseStore("postgres://synthetic.invalid/synthetic", pool);

    await store.listPatients();
    await store.listPatients(true);

    expect(pool.queries[0].text).toContain("FROM patients");
    expect(pool.queries[0].text).toContain("deleted_at IS NULL");
    expect(pool.queries[0].text).toContain("ORDER BY updated_at DESC");
    expect(pool.queries[0].text).not.toContain("SELECT *");
    expect(pool.queries[1].values?.[0]).toBe(true);
  });
});

// ─── TaskItemStore mappers ────────────────────────────────────────────────────

function taskItemEnvelope(overrides: Partial<TaskItemEnvelope> = {}): TaskItemEnvelope {
  const id = uuid(60);
  return {
    contractVersion: 1,
    recordType: "taskItem",
    record: {
      id,
      patientId: uuid(50),
      dueDate: iso(120),
      status: "pending",
      createdAt: iso(0),
      updatedAt: iso(5)
    },
    sync: {
      stableId: id,
      syncVersion: 1,
      createdAt: iso(0),
      updatedAt: iso(5),
      deletedAt: null,
      lastSyncedAt: null,
      baseSyncVersion: null,
      updateSource: "web",
      sourceDeviceId: null,
      updatedByUserId: "synthetic-user",
      conflict: null
    },
    ...overrides
  };
}

function taskItemRow(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  const env = taskItemEnvelope();
  return {
    stable_id: env.sync.stableId,
    contract_version: 1,
    record_type: "taskItem",
    patient_id: env.record.patientId,
    due_date: env.record.dueDate,
    status: env.record.status,
    created_at: env.record.createdAt,
    updated_at: env.record.updatedAt,
    deleted_at: env.sync.deletedAt,
    last_synced_at: env.sync.lastSyncedAt,
    sync_version: env.sync.syncVersion,
    base_sync_version: env.sync.baseSyncVersion,
    update_source: env.sync.updateSource,
    source_device_id: env.sync.sourceDeviceId,
    updated_by_user_id: env.sync.updatedByUserId,
    conflict_metadata: env.sync.conflict,
    ...overrides
  };
}

describe("PostgresCaseStore task-item store seam", () => {
  it("upsertTaskItem writes all record and sync columns", async () => {
    const pool = new CapturingPool();
    const store = new PostgresCaseStore("postgres://synthetic.invalid/synthetic", pool);
    const env = taskItemEnvelope();

    await store.upsertTaskItem(env);

    expect(pool.queries).toHaveLength(1);
    const { text, values } = pool.queries[0];
    expect(text).toContain("INSERT INTO task_items");
    expect(text).toContain("ON CONFLICT (stable_id) DO UPDATE SET");
    expect(text).toContain("patient_id");
    expect(text).toContain("due_date");
    expect(text).toContain("status");
    expect(text).toContain("RETURNING");
    // stable_id is $1, patient_id is $2, due_date is $3, status is $4
    expect(values?.[0]).toBe(env.sync.stableId);
    expect(values?.[1]).toBe(uuid(50));
    expect(values?.[2]).toBe(iso(120));
    expect(values?.[3]).toBe("pending");
    // All 14 params present
    expect(values).toHaveLength(14);
  });

  it("rowToTaskItemEnvelope round-trips a task_items row back to an envelope", () => {
    const row = taskItemRow();
    const env = rowToTaskItemEnvelope(row);

    expect(env.recordType).toBe("taskItem");
    expect(env.contractVersion).toBe(1);
    expect(env.record.patientId).toBe(uuid(50));
    expect(env.record.status).toBe("pending");
    expect(env.sync.stableId).toBe(env.record.id);
    expect(env.sync.syncVersion).toBe(1);
    expect(env.sync.updateSource).toBe("web");
    expect(env.sync.updatedByUserId).toBe("synthetic-user");
    expect(env.sync.conflict).toBeNull();
    expect(env.sync.deletedAt).toBeNull();
  });

  it("rowToTaskItemEnvelope handles null patientId and null dueDate", () => {
    const row = taskItemRow({ patient_id: null, due_date: null });
    const env = rowToTaskItemEnvelope(row);

    expect(env.record.patientId).toBeNull();
    expect(env.record.dueDate).toBeNull();
  });

  it("listTaskItems excludes deleted rows by default and includes them when flag is true", async () => {
    const pool = new CapturingPool();
    const store = new PostgresCaseStore("postgres://synthetic.invalid/synthetic", pool);

    await store.listTaskItems();
    await store.listTaskItems(true);

    expect(pool.queries[0].text).toContain("FROM task_items");
    expect(pool.queries[0].text).toContain("deleted_at IS NULL");
    expect(pool.queries[0].text).toContain("ORDER BY updated_at DESC");
    expect(pool.queries[0].text).not.toContain("SELECT *");
    expect(pool.queries[1].values?.[0]).toBe(true);
  });
});

// ─── OperationalAssetStore mappers ───────────────────────────────────────────

function operationalAssetEnvelope(overrides: Partial<OperationalAssetEnvelope> = {}): OperationalAssetEnvelope {
  const id = uuid(70);
  return {
    contractVersion: 1,
    recordType: "operationalAsset",
    record: {
      id,
      templateKey: null,
      name: "Synthetic Scanner",
      categoryKey: "scanner",
      statusKey: "active",
      manufacturer: "Synth Corp",
      modelName: "X-1000",
      serialNumber: "SYN-0001",
      assetTag: null,
      location: "Lab A",
      systemURL: null,
      vendorName: null,
      installedAt: iso(0),
      calibrationDueAt: iso(240),
      preventiveMaintenanceDueAt: null,
      serviceFollowUpAt: null,
      warrantyExpiresAt: null,
      licenseRenewsAt: null,
      recordReviewDueAt: null,
      serviceTicketReference: null,
      repeatedIssueCount: 0,
      createdAt: iso(0),
      updatedAt: iso(5)
    },
    sync: {
      stableId: id,
      syncVersion: 1,
      createdAt: iso(0),
      updatedAt: iso(5),
      deletedAt: null,
      lastSyncedAt: null,
      baseSyncVersion: null,
      updateSource: "web",
      sourceDeviceId: null,
      updatedByUserId: "synthetic-user",
      conflict: null
    },
    ...overrides
  };
}

function operationalAssetRow(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  const env = operationalAssetEnvelope();
  return {
    stable_id: env.sync.stableId,
    contract_version: 1,
    record_type: "operationalAsset",
    template_key: env.record.templateKey,
    name: env.record.name,
    category_key: env.record.categoryKey,
    status_key: env.record.statusKey,
    manufacturer: env.record.manufacturer,
    model_name: env.record.modelName,
    serial_number: env.record.serialNumber,
    asset_tag: env.record.assetTag,
    location: env.record.location,
    system_url: env.record.systemURL,
    vendor_name: env.record.vendorName,
    installed_at: env.record.installedAt,
    calibration_due_at: env.record.calibrationDueAt,
    preventive_maintenance_due_at: env.record.preventiveMaintenanceDueAt,
    service_follow_up_at: env.record.serviceFollowUpAt,
    warranty_expires_at: env.record.warrantyExpiresAt,
    license_renews_at: env.record.licenseRenewsAt,
    record_review_due_at: env.record.recordReviewDueAt,
    service_ticket_reference: env.record.serviceTicketReference,
    repeated_issue_count: env.record.repeatedIssueCount,
    created_at: env.record.createdAt,
    updated_at: env.record.updatedAt,
    deleted_at: env.sync.deletedAt,
    last_synced_at: env.sync.lastSyncedAt,
    sync_version: env.sync.syncVersion,
    base_sync_version: env.sync.baseSyncVersion,
    update_source: env.sync.updateSource,
    source_device_id: env.sync.sourceDeviceId,
    updated_by_user_id: env.sync.updatedByUserId,
    conflict_metadata: env.sync.conflict,
    ...overrides
  };
}

describe("PostgresCaseStore operational-asset store seam", () => {
  it("upsertOperationalAsset writes all record and sync columns", async () => {
    const pool = new CapturingPool();
    const store = new PostgresCaseStore("postgres://synthetic.invalid/synthetic", pool);
    const env = operationalAssetEnvelope();

    await store.upsertOperationalAsset(env);

    expect(pool.queries).toHaveLength(1);
    const { text, values } = pool.queries[0];
    expect(text).toContain("INSERT INTO operational_assets");
    expect(text).toContain("ON CONFLICT (stable_id) DO UPDATE SET");
    expect(text).toContain("template_key");
    expect(text).toContain("name");
    expect(text).toContain("category_key");
    expect(text).toContain("status_key");
    expect(text).toContain("manufacturer");
    expect(text).toContain("model_name");
    expect(text).toContain("serial_number");
    expect(text).toContain("calibration_due_at");
    expect(text).toContain("repeated_issue_count");
    expect(text).toContain("RETURNING");
    // stable_id is $1, template_key is $2, name is $3, category_key is $4, status_key is $5
    expect(values?.[0]).toBe(env.sync.stableId);
    expect(values?.[1]).toBeNull(); // templateKey
    expect(values?.[2]).toBe("Synthetic Scanner");
    expect(values?.[3]).toBe("scanner");
    expect(values?.[4]).toBe("active");
    // All 31 params present
    expect(values).toHaveLength(31);
  });

  it("rowToOperationalAssetEnvelope round-trips an operational_assets row back to an envelope", () => {
    const row = operationalAssetRow();
    const env = rowToOperationalAssetEnvelope(row);

    expect(env.recordType).toBe("operationalAsset");
    expect(env.contractVersion).toBe(1);
    expect(env.record.name).toBe("Synthetic Scanner");
    expect(env.record.categoryKey).toBe("scanner");
    expect(env.record.statusKey).toBe("active");
    expect(env.record.manufacturer).toBe("Synth Corp");
    expect(env.record.modelName).toBe("X-1000");
    expect(env.record.serialNumber).toBe("SYN-0001");
    expect(env.record.templateKey).toBeNull();
    expect(env.record.assetTag).toBeNull();
    expect(env.record.repeatedIssueCount).toBe(0);
    expect(env.sync.stableId).toBe(env.record.id);
    expect(env.sync.syncVersion).toBe(1);
    expect(env.sync.updateSource).toBe("web");
    expect(env.sync.conflict).toBeNull();
    expect(env.sync.deletedAt).toBeNull();
  });

  it("rowToOperationalAssetEnvelope round-trips a conflict object from a JSON string", () => {
    const conflict = {
      code: "sync_conflict" as const,
      conflictingFields: ["statusKey"],
      serverSyncVersion: 5,
      clientBaseSyncVersion: 4,
      resolutionRequired: true as const
    };
    const row = operationalAssetRow({ conflict_metadata: JSON.stringify(conflict) });
    const env = rowToOperationalAssetEnvelope(row);

    expect(env.sync.conflict).toEqual(conflict);
  });

  it("listOperationalAssets excludes deleted rows by default and includes them when flag is true", async () => {
    const pool = new CapturingPool();
    const store = new PostgresCaseStore("postgres://synthetic.invalid/synthetic", pool);

    await store.listOperationalAssets();
    await store.listOperationalAssets(true);

    expect(pool.queries[0].text).toContain("FROM operational_assets");
    expect(pool.queries[0].text).toContain("deleted_at IS NULL");
    expect(pool.queries[0].text).toContain("ORDER BY updated_at DESC");
    expect(pool.queries[0].text).not.toContain("SELECT *");
    expect(pool.queries[1].values?.[0]).toBe(true);
  });
});


describe("case sync database snapshot page", () => {
  it("reads fence, content and lexicographic page in one statement without monitoring privileges", async () => {
    const pool = new ScriptedPool([[
      {feed_epoch: uuid(2), snapshot_xmax: "9007199254740997", fence_xid: "9007199254740995", has_waiting: true, cursor_known: true}
    ]]);
    const store = new PostgresCaseStore("postgresql://synthetic.invalid/synthetic", pool);
    const after = {xid: "9007199254740993", stableId: uuid(1)};
    expect(await store.readCaseSyncPage({after, limit: 3})).toEqual({
      rows: [], feedEpoch: uuid(2), snapshotXmax: "9007199254740997",
      fenceXid: "9007199254740995", hasWaiting: true, cursorKnown: true
    });
    expect(pool.queries).toHaveLength(1);
    expect(pool.queries[0].values).toEqual([after.xid, after.stableId, 3, null, null]);
    expect(pool.queries[0].text).toContain("pg_snapshot_xmin(snapshot)");
    expect(pool.queries[0].text).toContain("pg_snapshot_xmax(snapshot)");
    expect(pool.queries[0].text).toContain("pg_current_snapshot()");
    expect(pool.queries[0].text).toContain("FROM sync_feed_epochs ORDER BY generation DESC LIMIT 1");
    expect(pool.queries[0].text).toContain("COALESCE(c.sync_xid, '0'::xid8) < (SELECT xid FROM fence)");
    expect(pool.queries[0].text).toContain("waiting AS MATERIALIZED");
    expect(pool.queries[0].text).toContain("COALESCE(c.sync_xid, '0'::xid8) >= (SELECT xid FROM fence)");
    expect(pool.queries[0].text).toContain("ORDER BY COALESCE(c.sync_xid, '0'::xid8) DESC, c.stable_id DESC");
    expect(pool.queries[0].text).not.toMatch(/pg_stat_activity|pg_read_all_stats|clock_timestamp/);
  });
  it("reads the current epoch and checks future-row status without assigning an xid", async () => {
    const epoch = {feed_epoch: uuid(2), reason: "restore_rebaseline"};
    const pool = new ScriptedPool([[epoch], [{
      ...epoch, generation_text: "9007199254740998", snapshot_xmax: "9007199254740997",
      active_rows: 1_000_000, tombstone_rows: 23, future_rows: 5
    }]]);
    const store = new PostgresCaseStore("postgresql://synthetic.invalid/synthetic", pool);
    expect(await store.readSyncFeedEpoch()).toEqual({feedEpoch: uuid(2), reason: "restore_rebaseline"});
    expect(await store.syncFeedStatus()).toEqual({
      feedEpoch: uuid(2), reason: "restore_rebaseline", generation: "9007199254740998",
      snapshotXmax: "9007199254740997", hasFutureRows: true,
      counts: { activeRows: 1_000_000, tombstoneRows: 23, futureRows: 5 }
    });
    expect(pool.queries[1].text).toContain("pg_snapshot_xmax(pg_current_snapshot())");
    expect(pool.queries[1].values).toEqual([1_000_000]);
    expect(pool.queries[1].text).toContain("generation::text AS generation_text");
    expect(pool.queries[1].text).toContain(">= snapshot.xmax");
    expect(pool.queries[1].text).not.toContain("pg_current_xact_id(");
  });

  it("fails closed if no fence metadata is returned", async () => {
    const store = new PostgresCaseStore("postgresql://synthetic.invalid/synthetic", new ScriptedPool([[]]));
    await expect(store.readCaseSyncPage({limit: 1})).rejects.toThrow("snapshot fence is unavailable");
  });
});

function cdlCaseRow(envelope: CDLCaseSyncEnvelope): Record<string, unknown> {
  const { record, sync } = envelope;
  return {
    stable_id: sync.stableId,
    case_date: record.caseDate,
    direction: record.direction,
    status: record.status,
    provider_name: record.providerName,
    patient_identifier: record.patientIdentifier,
    case_type: record.caseType,
    priority: record.priority,
    lab_name: record.labName,
    doctor_case_id: record.doctorCaseId,
    needs_review: record.needsReview,
    created_at: sync.createdAt,
    updated_at: sync.updatedAt,
    deleted_at: sync.deletedAt,
    last_synced_at: sync.lastSyncedAt,
    sync_version: sync.syncVersion,
    base_sync_version: sync.baseSyncVersion,
    update_source: sync.updateSource,
    source_device_id: sync.sourceDeviceId,
    updated_by_user_id: sync.updatedByUserId,
    conflict_metadata: null
  };
}

describe("PostgresCaseStore archive transitions", () => {
  const transitionTime = iso(40);

  function transition(kind: "archive" | "unarchive", overrides: Partial<CaseArchiveTransition> = {}): CaseArchiveTransition {
    const stableId = syntheticSeedCases[0].sync.stableId;
    return {
      kind,
      stableId,
      expectedSyncVersion: 3,
      timestamp: transitionTime,
      updateSource: "web",
      sourceDeviceId: null,
      audit: {
        id: "00000000-0000-4000-8000-0000000000b1",
        actorId: "synthetic-admin",
        role: "admin",
        action: kind === "archive" ? "soft_delete" : "soft_restore",
        recordId: stableId,
        sourceClient: "web",
        timestamp: transitionTime,
        changedFields: ["deletedAt"]
      },
      ...overrides
    };
  }

  function transitionedRow(kind: "archive" | "unarchive"): Record<string, unknown> {
    return {
      ...cdlCaseRow({
        ...syntheticSeedCases[0],
        sync: {
          ...syntheticSeedCases[0].sync,
          syncVersion: 4,
          baseSyncVersion: 3,
          updatedAt: transitionTime,
          deletedAt: kind === "archive" ? transitionTime : null,
          updateSource: "web",
          updatedByUserId: "synthetic-admin"
        }
      }),
      archive_transition_audit_rows: "1"
    };
  }

  class FailingPool implements QueryablePool {
    readonly queries: { text: string; values?: unknown[] }[] = [];

    async query(text: string, values?: unknown[]): Promise<{ rows: Record<string, unknown>[] }> {
      this.queries.push({ text, values });
      throw Object.assign(new Error("new row for relation \"audit_events\" violates check constraint"), { code: "23514" });
    }

    async end(): Promise<void> {}
  }

  it("archives and inserts the audit row in ONE statement driven by UPDATE ... RETURNING", async () => {
    const pool = new ScriptedPool([[transitionedRow("archive")]]);
    const store = new PostgresCaseStore("postgresql://unused", pool);

    const saved = await store.applyCaseArchiveTransition(transition("archive"));

    expect(pool.queries).toHaveLength(1);
    const sql = pool.queries[0].text.replace(/\s+/gu, " ");
    expect(sql).toMatch(/^WITH transitioned AS \( UPDATE cdl_cases SET deleted_at = \$3::timestamptz, updated_at = \$3::timestamptz,/u);
    expect(sql).toContain("sync_version = sync_version + 1, base_sync_version = sync_version,");
    expect(sql).toContain("sync_xid = pg_current_xact_id()");
    expect(sql).toContain("WHERE stable_id = $1 AND sync_version = $2::bigint AND deleted_at IS NULL RETURNING *");
    expect(sql).toContain(
      "INSERT INTO audit_events ( id, actor_id, role, action, record_id, source_client, timestamp, changed_fields ) SELECT $7, $6, $8, $9, transitioned.stable_id, $10, $3::timestamptz, $11 FROM transitioned RETURNING id"
    );
    expect(sql).toContain("FROM transitioned");
    expect(sql).not.toMatch(/VALUES/u);
    expect(pool.queries[0].values).toEqual([
      syntheticSeedCases[0].sync.stableId,
      3,
      transitionTime,
      "web",
      null,
      "synthetic-admin",
      "00000000-0000-4000-8000-0000000000b1",
      "admin",
      "soft_delete",
      "web",
      ["deletedAt"]
    ]);
    expect(saved!.sync).toMatchObject({ syncVersion: 4, baseSyncVersion: 3, deletedAt: transitionTime, updatedAt: transitionTime });
  });

  it("unarchives by clearing deleted_at only on an archived row at the expected version", async () => {
    const pool = new ScriptedPool([[transitionedRow("unarchive")]]);
    const store = new PostgresCaseStore("postgresql://unused", pool);

    const saved = await store.applyCaseArchiveTransition(transition("unarchive"));

    const sql = pool.queries[0].text.replace(/\s+/gu, " ");
    expect(sql).toContain("UPDATE cdl_cases SET deleted_at = NULL, updated_at = $3::timestamptz,");
    expect(sql).toContain("WHERE stable_id = $1 AND sync_version = $2::bigint AND deleted_at IS NOT NULL RETURNING *");
    expect(pool.queries[0].values?.[8]).toBe("soft_restore");
    expect(saved!.sync.deletedAt).toBeNull();
  });

  // The next two are SQL-shape tests: a mock pool cannot execute SQL, so they pin the statement
  // shape that makes PostgreSQL itself enforce "zero events on version mismatch" and "audit failure
  // rolls back the case write". The behaviour is proven against a real server by
  // tests/cdlCaseArchiveTransitionPostgres.live.test.ts (CASE_ARCHIVE_TEST_DATABASE_URL).
  function singleTransitionStatement(pool: { queries: { text: string }[] }): string {
    expect(pool.queries).toHaveLength(1);
    const sql = pool.queries[0].text.replace(/\s+/gu, " ").trim();
    // Exactly one UPDATE and one audit INSERT, both inside the one WITH statement, and the INSERT's
    // only row source is the UPDATE's RETURNING set: a version-check miss yields zero rows to insert.
    expect(sql.match(/\bUPDATE cdl_cases\b/gu)).toHaveLength(1);
    expect(sql.match(/\bINSERT INTO audit_events\b/gu)).toHaveLength(1);
    expect(sql).toMatch(/^WITH transitioned AS \( UPDATE cdl_cases .* RETURNING \* \), transition_audit AS \( INSERT INTO audit_events /u);
    expect(sql).toMatch(/INSERT INTO audit_events \([^)]*\) SELECT [^;]* FROM transitioned RETURNING id \)/u);
    expect(sql).not.toMatch(/\b(VALUES|BEGIN|COMMIT|SAVEPOINT)\b/u);
    return sql;
  }

  it("SQL shape: a version-check miss returns null from one statement whose audit INSERT selects only FROM transitioned", async () => {
    const pool = new ScriptedPool([[]]);
    const store = new PostgresCaseStore("postgresql://unused", pool);

    expect(await store.applyCaseArchiveTransition(transition("archive"))).toBeNull();
    const sql = singleTransitionStatement(pool);
    expect(sql).toContain("WHERE stable_id = $1 AND sync_version = $2::bigint AND deleted_at IS NULL RETURNING *");
  });

  it("SQL shape: an audit insert failure surfaces from the one statement with no separate case write or retry", async () => {
    const pool = new FailingPool();
    const store = new PostgresCaseStore("postgresql://unused", pool);

    await expect(store.applyCaseArchiveTransition(transition("archive"))).rejects.toThrow(/audit_events/u);
    singleTransitionStatement(pool);
  });

  it("fails closed if the statement returns a case row without its audit row", async () => {
    const pool = new ScriptedPool([[{ ...transitionedRow("archive"), archive_transition_audit_rows: "0" }]]);
    const store = new PostgresCaseStore("postgresql://unused", pool);

    await expect(store.applyCaseArchiveTransition(transition("archive"))).rejects.toThrow(/audit row was not written/u);
  });

  it("refuses an audit row for a different case or time before querying", async () => {
    const pool = new CapturingPool();
    const store = new PostgresCaseStore("postgresql://unused", pool);
    const base = transition("archive");

    await expect(
      store.applyCaseArchiveTransition({ ...base, audit: { ...base.audit, recordId: syntheticSeedCases[1].sync.stableId } })
    ).rejects.toThrow(/transitioned case/u);
    await expect(store.applyCaseArchiveTransition({ ...base, audit: { ...base.audit, timestamp: iso(41) } })).rejects.toThrow(
      /transition timestamp/u
    );
    expect(pool.queries).toEqual([]);
  });
});

describe("case audit event exact-match read", () => {
  const recordId = syntheticSeedCases[0].sync.stableId;
  const details = ["baseSyncVersion:2", "syncVersion:3", "clientId:iphone-synthetic-1"];
  const match = { action: "iphone_sync_archive" as const, actorId: "synthetic-operator", changedFields: details };

  function event(id: string, overrides: Partial<AuditEvent> = {}): AuditEvent {
    return {
      id,
      actorId: "synthetic-operator",
      role: "operator",
      action: "iphone_sync_archive",
      recordId,
      sourceClient: "iphone-sync",
      timestamp: iso(10),
      changedFields: ["deletedAt", ...details],
      ...overrides
    };
  }

  it("matches action, actor and contained changedFields through the record_id index, not the newest row", async () => {
    const pool = new ScriptedPool([[{ id: uuid(9), actor_id: "synthetic-operator", role: "operator", action: "iphone_sync_archive", record_id: recordId, source_client: "iphone-sync", timestamp: iso(5), changed_fields: ["deletedAt", ...details] }], []]);
    const store = new PostgresCaseStore("postgresql://unused", pool);

    expect(await store.findCaseAuditEvent(recordId, match)).toMatchObject({ id: uuid(9), action: "iphone_sync_archive", changedFields: ["deletedAt", ...details] });
    expect(await store.findCaseAuditEvent(recordId, { ...match, changedFields: [] })).toBeNull();

    const sql = pool.queries[0].text.replace(/\s+/gu, " ").trim();
    expect(sql).toBe(
      "SELECT * FROM audit_events WHERE record_id = $1 AND action = $2 AND actor_id = $3 AND changed_fields @> $4::text[] ORDER BY timestamp DESC, id DESC LIMIT 1"
    );
    expect(pool.queries[0].values).toEqual([recordId, "iphone_sync_archive", "synthetic-operator", details]);
    expect(pool.queries[1].values).toEqual([recordId, "iphone_sync_archive", "synthetic-operator", []]);
  });

  it("matches the memory store the same way, whatever rows tie or sort after the match", async () => {
    const store = new MemoryCaseStore();
    await store.addAuditEvent(event("00000000-0000-4000-8000-0000000000e1"));
    // Same timestamp, higher ids, or newer: none of these change which row matches.
    await store.addAuditEvent(event("00000000-0000-4000-8000-0000000000e9", { action: "update", changedFields: ["priority"] }));
    await store.addAuditEvent(event("00000000-0000-4000-8000-0000000000e8", { action: "soft_restore", timestamp: iso(11), changedFields: ["deletedAt"] }));
    await store.addAuditEvent(event("00000000-0000-4000-8000-0000000000e7", { actorId: "synthetic-other-operator", timestamp: iso(12) }));
    await store.addAuditEvent(event("00000000-0000-4000-8000-0000000000e6", { changedFields: ["deletedAt", "baseSyncVersion:2", "syncVersion:3"], timestamp: iso(12) }));
    await store.addAuditEvent(event("00000000-0000-4000-8000-0000000000e5", { recordId: syntheticSeedCases[1].sync.stableId, timestamp: iso(12) }));

    expect((await store.findCaseAuditEvent(recordId, match))!.id).toBe("00000000-0000-4000-8000-0000000000e1");
    expect(await store.findCaseAuditEvent(recordId, { ...match, actorId: "synthetic-admin" })).toBeNull();
    expect(await store.findCaseAuditEvent(recordId, { ...match, action: "soft_delete" })).toBeNull();
    expect(await store.findCaseAuditEvent(recordId, { ...match, changedFields: [...details, "clientId:iphone-synthetic-2"] })).toBeNull();
    expect(await store.findCaseAuditEvent(uuid(77), match)).toBeNull();

    // Among several matches, newest timestamp then highest id, as in PostgreSQL.
    await store.addAuditEvent(event("00000000-0000-4000-8000-0000000000e2", { timestamp: iso(13) }));
    await store.addAuditEvent(event("00000000-0000-4000-8000-0000000000e3", { timestamp: iso(13) }));
    expect((await store.findCaseAuditEvent(recordId, match))!.id).toBe("00000000-0000-4000-8000-0000000000e3");
  });
});

describe("PostgreSQL audit page query", () => {
  it("binds the scope, tuple and row limit while retaining the legacy response timestamp", async () => {
    const recordId = uuid(7);
    const after = { timestamp: "2026-06-08T13:05:00.000999Z", id: uuid(20) };
    const pool = new ScriptedPool([[
      {
        id: uuid(19), actor_id: "synthetic-operator", role: "operator",
        action: "iphone_sync_conflict", record_id: recordId, source_client: "synthetic-phone",
        timestamp: iso(5), changed_fields: ["status"], paging_timestamp: "2026-06-08T13:05:00.000123Z"
      }
    ]]);
    const store = new PostgresCaseStore("postgresql://synthetic.invalid/synthetic", pool);
    expect(await store.listAuditEventPage(recordId, {
      action: "iphone_sync_conflict", activeCasesOnly: true, limit: 2, after
    })).toEqual([{
      event: {
        id: uuid(19), actorId: "synthetic-operator", role: "operator", action: "iphone_sync_conflict",
        recordId, sourceClient: "synthetic-phone", timestamp: iso(5), changedFields: ["status"]
      },
      position: { timestamp: "2026-06-08T13:05:00.000123Z", id: uuid(19) }
    }]);

    expect(pool.queries).toHaveLength(1);
    const [query] = pool.queries;
    expect(query.values).toEqual([recordId, "iphone_sync_conflict", after.timestamp, after.id, 2]);
    expect(query.text).toContain("a.record_id = $1::uuid AND a.action = $2::text");
    expect(query.text).toContain("c.stable_id = a.record_id AND c.deleted_at IS NULL");
    expect(query.text).toContain("(a.timestamp, a.id) < ($3::timestamptz, $4::uuid)");
    expect(query.text).toContain("ORDER BY a.timestamp DESC, a.id DESC");
    expect(query.text).toContain("LIMIT $5::integer");
  });
});

describe("audit routes with the PostgreSQL store", () => {
  it("keeps the legacy path unbounded and binds scoped continuations and limits", async () => {
    const recordId = uuid(40);
    const rows = [uuid(42), uuid(41)].map((id) => ({
      id, actor_id: "synthetic-operator", role: "operator", action: "update", record_id: recordId,
      source_client: "synthetic-phone", timestamp: iso(5), changed_fields: ["status"],
      paging_timestamp: "2026-06-08T13:05:00.000000Z"
    }));
    const pool = new ScriptedPool([rows, rows, rows.slice(1), []]);
    const store = new PostgresCaseStore("postgresql://synthetic.invalid/synthetic", pool);
    const app = buildApp({ config: testConfig(), store });
    const url = `/v1/audit/cdl-cases/${recordId}`;
    const headers = { "x-dev-user": "synthetic-audit-viewer", "x-dev-role": "viewer" };

    try {
      const legacy = await app.inject({ url, headers });
      expect(legacy.statusCode).toBe(200);
      const first = await app.inject({ url: `${url}?limit=1`, headers });
      expect(first.statusCode).toBe(200);
      expect(first.json().nextCursor).toEqual(expect.any(String));
      const second = await app.inject({ url: `${url}?limit=1&cursor=${first.json().nextCursor}`, headers });
      expect(second.statusCode).toBe(200);
      expect(legacy.json()).toEqual({ data: [...first.json().data, ...second.json().data], nextCursor: null });
      expect(legacy.json().data.map(({ id }: AuditEvent) => id)).toEqual([uuid(42), uuid(41)]);
      expect(second.json().nextCursor).toBeNull();

      expect(pool.queries[0].text).not.toContain("LIMIT");
      expect(pool.queries[1].text).toContain("ORDER BY a.timestamp DESC, a.id DESC");
      expect(pool.queries[1].text).toContain("c.deleted_at IS NULL");
      expect(pool.queries[1].values).toEqual([recordId, 2]);
      expect(pool.queries[2].values).toEqual([recordId, rows[0].paging_timestamp, rows[0].id, 2]);

      const admin = await app.inject({
        url: `${url}?limit=500`,
        headers: { ...headers, "x-dev-role": "admin" }
      });
      expect(admin.statusCode).toBe(200);
      expect(pool.queries[3].text).not.toContain("c.deleted_at IS NULL");
      expect(pool.queries[3].values).toEqual([recordId, 501]);

      for (const invalidUrl of [`${url}?limit=0`, `${url}?limit=501`, `${url}?cursor=YQ`, `/v1/audit/cdl-cases/${uuid(0)}`]) {
        const result = await app.inject({ url: invalidUrl, headers });
        expect(result.statusCode).toBe(400);
        expect(result.json().error).toBe("validation_failed");
      }
      expect(pool.queries).toHaveLength(4);
    } finally {
      await app.close();
    }
  });
});

describe("device-record push stores", () => {
  function readDeviceRecord(store: DeviceRecordPushStore, envelope: DeviceRecordEnvelope) {
    const methods = {
      patient: store.getPatient.bind(store),
      taskItem: store.getTaskItem.bind(store),
      doctorContact: store.getDoctorContact.bind(store),
      operationalAsset: store.getOperationalAsset.bind(store)
    };
    return methods[envelope.recordType](envelope.sync.stableId);
  }

  function conflictFor(field: string, version: number): DeviceRecordConflict {
    return {
      code: "sync_conflict", conflictingFields: [field, "raw-sentinel@example.test", field],
      serverSyncVersion: version, clientBaseSyncVersion: 0, resolutionRequired: true
    };
  }

  it.each(pushCases)("uses one SQL statement per push or conflict on $table", async ({ envelope, table, action, field, column }) => {
    const pool = new ScriptedPool([[{ status: "upserted", sync_version: 1, audit_rows: 1 }], [{ audit_rows: 1 }]]);
    const store = new PostgresCaseStore("postgres://synthetic.invalid/synthetic", pool);
    expect(await store.applyDeviceRecordPushWrite(envelope, pushActor)).toEqual({ status: "upserted", syncVersion: 1 });
    expect(await store.setDeviceRecordConflict(envelope.recordType, envelope.sync.stableId, conflictFor(field, 1), pushActor)).toBe(true);
    expect(pool.queries).toHaveLength(2);

    const [push, conflict] = pool.queries;
    expect(push.text).toContain(`SELECT * FROM ${table} WHERE stable_id = $1 FOR UPDATE`);
    expect(push.text).toContain(`UPDATE ${table} AS target`);
    expect(push.text).toContain(`${column} = i.${column}`);
    expect(push.text).toContain("c.sync_version = $2");
    expect(push.text).toContain("c.deleted_at IS NULL AND cardinality(c.changed_fields) > 0");
    expect(push.text).toContain("ON CONFLICT (stable_id) DO NOTHING");
    expect(push.text).toContain("INSERT INTO audit_events");
    expect(push.text).toContain("changed_fields FROM saved");
    expect(push.text).not.toContain("deleted_at =");
    expect(push.values).toContain(`${action}_iphone_push`);
    expect(push.values).not.toContain(envelope.sync.syncVersion);
    expect(push.values).not.toContain(envelope.sync.updatedByUserId);

    expect(conflict.text).toContain(`UPDATE ${table} SET conflict_metadata = $3::jsonb`);
    expect(conflict.text).toContain("WHERE stable_id = $1 AND sync_version = $2");
    expect(conflict.text).toContain("INSERT INTO audit_events");
    expect(conflict.text).toContain("FROM conflicted");
    expect(conflict.values).toContain(`${action}_iphone_conflict`);
    expect(conflict.values?.at(-1)).toEqual([field]);
    expect(JSON.stringify(conflict.values)).not.toContain("raw-sentinel");
  });

  it.each(pushCases)("enforces CAS, unchanged and conflict rules in memory for $table", async ({ envelope, field, value, action }) => {
    const store = new MemoryCaseStore();
    const id = envelope.sync.stableId;
    const withBase = (baseSyncVersion: number) => ({ ...envelope, sync: { ...envelope.sync, baseSyncVersion } });
    expect(await store.applyDeviceRecordPushWrite(withBase(1), pushActor)).toEqual({ status: "unknown_base_version" });
    expect(await store.applyDeviceRecordPushWrite(envelope, pushActor)).toEqual({ status: "upserted", syncVersion: 1 });
    const first = await readDeviceRecord(store, envelope);
    expect(first?.sync).toMatchObject({ syncVersion: 1, deletedAt: null, updatedByUserId: pushActor.id, updateSource: "iphone" });
    const audits = await store.listAuditEvents(id);
    expect(audits).toHaveLength(1);

    const stale = { ...withBase(0), record: { ...envelope.record, [field]: value } } as DeviceRecordEnvelope;
    expect(await store.applyDeviceRecordPushWrite(stale, pushActor)).toEqual({ status: "sync_conflict" });
    expect(await store.applyDeviceRecordPushWrite(withBase(1), pushActor)).toEqual({ status: "unchanged", syncVersion: 1 });
    expect(await readDeviceRecord(store, envelope)).toEqual(first);
    expect(await store.listAuditEvents(id)).toEqual(audits);

    const changed = { ...stale, sync: { ...stale.sync, baseSyncVersion: 1 } };
    expect(await store.applyDeviceRecordPushWrite(changed, pushActor)).toEqual({ status: "upserted", syncVersion: 2 });
    const second = await readDeviceRecord(store, envelope);
    expect(second?.record).toMatchObject({ [field]: value, createdAt: first?.record.createdAt });
    expect(await store.listAuditEvents(id)).toContainEqual(expect.objectContaining({
      action: `${action}_iphone_push`, actorId: pushActor.id, changedFields: [field]
    }));

    expect(await store.setDeviceRecordConflict(envelope.recordType, id, conflictFor(field, 1), pushActor)).toBe(false);
    expect(await store.setDeviceRecordConflict(envelope.recordType, id, conflictFor(field, 2), pushActor)).toBe(true);
    const conflicted = await readDeviceRecord(store, envelope);
    expect(conflicted).toEqual({ ...second, sync: { ...second!.sync, conflict: { ...conflictFor(field, 2), conflictingFields: [field] } } });
    expect(await store.listAuditEvents(id)).toHaveLength(3);
    expect(await store.listAuditEvents(id)).toContainEqual(expect.objectContaining({
      action: `${action}_iphone_conflict`, actorId: pushActor.id, changedFields: [field]
    }));
  });

  it.each(pushCases)("preserves tombstones in memory for $table", async ({ envelope, field, value }) => {
    const store = new MemoryCaseStore();
    const tombstone = { ...envelope, sync: { ...envelope.sync, syncVersion: 4 } };
    switch (tombstone.recordType) {
      case "patient": await store.upsertPatient(tombstone); break;
      case "taskItem": await store.upsertTaskItem(tombstone); break;
      case "doctorContact": await store.upsertDoctorContact(tombstone); break;
      case "operationalAsset": await store.upsertOperationalAsset(tombstone); break;
    }
    expect(await store.applyDeviceRecordPushWrite({
      ...envelope,
      record: { ...envelope.record, [field]: value },
      sync: { ...envelope.sync, baseSyncVersion: 4, deletedAt: null }
    } as DeviceRecordEnvelope, pushActor)).toEqual({ status: "backend_deleted" });
    expect(await readDeviceRecord(store, envelope)).toEqual(tombstone);
    expect(await store.listAuditEvents(envelope.sync.stableId)).toEqual([]);
  });
});
