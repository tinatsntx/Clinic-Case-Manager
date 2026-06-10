import { describe, expect, it } from "vitest";
import { PostgresCaseStore, rowToDoctorContactEnvelope, rowToLabWorkLogEnvelope, type QueryablePool } from "../src/db/postgres";
import { syntheticSeedCases } from "../src/db/seedData";
import type { LabWorkLogEnvelope } from "../src/validation/labWorkLog";
import type { DoctorContactEnvelope } from "../src/validation/doctorContact";
import type { PendingReviewBatch } from "../src/validation/pendingReview";

class CapturingPool implements QueryablePool {
  readonly queries: { text: string; values?: unknown[] }[] = [];

  async query(text: string, values?: unknown[]): Promise<{ rows: Record<string, unknown>[] }> {
    this.queries.push({ text, values });
    return { rows: [] };
  }

  async end(): Promise<void> {}
}

function uuid(number: number): string {
  return `00000000-0000-0000-0000-${number.toString().padStart(12, "0")}`;
}

function iso(minutes: number): string {
  return new Date(Date.UTC(2026, 5, 8, 13, minutes, 0)).toISOString();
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
    expect(pool.queries[0].text).toContain("WHERE stable_id = $1 AND sync_version = $39");
    expect(pool.queries[0].values?.[38]).toBe(1);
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
