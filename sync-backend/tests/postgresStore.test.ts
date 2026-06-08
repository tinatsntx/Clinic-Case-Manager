import { describe, expect, it } from "vitest";
import { PostgresCaseStore, rowToLabWorkLogEnvelope, type QueryablePool } from "../src/db/postgres";
import { syntheticSeedCases } from "../src/db/seedData";
import type { LabWorkLogEnvelope } from "../src/validation/labWorkLog";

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
