import { describe, expect, it } from "vitest";
import type { LabWorkLogStore, SaveLabWorkLogOptions } from "../src/db/types";
import { LabWorkLogImportPlanner, LabWorkLogImportPlannerError } from "../src/services/labWorkLogImportPlanner";
import type { LabWorkLogEnvelope } from "../src/validation/labWorkLog";

class ReadOnlyLabWorkLogStore implements LabWorkLogStore {
  readonly rows = new Map<string, LabWorkLogEnvelope>();
  saveCalls = 0;

  constructor(rows: LabWorkLogEnvelope[] = []) {
    for (const row of rows) {
      this.rows.set(row.sync.stableId, row);
    }
  }

  async getLabWorkLog(stableId: string): Promise<LabWorkLogEnvelope | null> {
    return this.rows.get(stableId) ?? null;
  }

  async saveLabWorkLog(_envelope: LabWorkLogEnvelope, _options?: SaveLabWorkLogOptions): Promise<LabWorkLogEnvelope | null> {
    this.saveCalls += 1;
    throw new Error("dry-run planner must not write lab work logs");
  }

  async labWorkLogsSince(_since?: string): Promise<LabWorkLogEnvelope[]> {
    throw new Error("dry-run planner must not scan lab work logs");
  }

  async addAuditEvent(): Promise<void> {
    throw new Error("dry-run planner must not emit audit events");
  }
}

function uuid(number: number): string {
  return `00000000-0000-0000-0000-${number.toString().padStart(12, "0")}`;
}

function iso(minutes: number): string {
  return new Date(Date.UTC(2026, 5, 8, 14, minutes, 0)).toISOString();
}

function labEnvelope(
  number: number,
  overrides: {
    record?: Partial<LabWorkLogEnvelope["record"]>;
    sync?: Partial<LabWorkLogEnvelope["sync"]>;
  } = {}
): LabWorkLogEnvelope {
  const id = uuid(number);
  const base: LabWorkLogEnvelope = {
    contractVersion: 1,
    recordType: "labWorkLog",
    record: {
      id,
      source: "inHouseLab",
      status: "inProgress",
      doctorName: "Synthetic Lab Doctor",
      patientDisplayKey: "SYNTHETIC, S8001",
      taskTypeKeys: ["customTray", "pourUpCase"],
      primaryTaskTypeKey: "customTray",
      workUnitCount: 1,
      batchWorkCount: 1,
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
      linkedCDLCaseNumber: null,
      createdByTech: "Synthetic Tech",
      completedByTech: null,
      createdAt: iso(0),
      updatedAt: iso(10),
      isArchived: false
    },
    sync: {
      stableId: id,
      syncVersion: 1,
      createdAt: iso(0),
      updatedAt: iso(10),
      deletedAt: null,
      lastSyncedAt: null,
      baseSyncVersion: 0,
      updateSource: "iphone",
      sourceDeviceId: "synthetic-device",
      updatedByUserId: null,
      conflict: null
    }
  };
  return {
    ...base,
    record: {
      ...base.record,
      ...overrides.record
    },
    sync: {
      ...base.sync,
      ...overrides.sync
    }
  };
}

describe("LabWorkLogImportPlanner", () => {
  it("accepts every contracted lab status as projected rows", async () => {
    const statuses: LabWorkLogEnvelope["record"]["status"][] = [
      "received",
      "inProgress",
      "onHold",
      "sentOut",
      "completed",
      "cancelled"
    ];
    const planner = new LabWorkLogImportPlanner(new ReadOnlyLabWorkLogStore());

    const summary = await planner.dryRun({
      labWorkLogs: statuses.map((status, index) => labEnvelope(index + 1, { record: { status } }))
    });

    expect(summary).toMatchObject({
      recordsFound: 6,
      accepted: 6,
      newRows: 6,
      skipped: 0,
      conflicts: 0,
      committed: false
    });
  });

  it("dry-runs projected lab rows with count-only new, update, and unchanged decisions", async () => {
    const currentUpdate = labEnvelope(2, {
      record: { status: "received", updatedAt: iso(8) },
      sync: { syncVersion: 2, updatedAt: iso(8) }
    });
    const incomingUpdate = labEnvelope(2, {
      record: { status: "inProgress", updatedAt: iso(15) },
      sync: { syncVersion: 3, baseSyncVersion: 2, updatedAt: iso(15) }
    });
    const currentUnchanged = labEnvelope(3, {
      sync: { syncVersion: 9, baseSyncVersion: 8, updatedAt: iso(30) }
    });
    const incomingUnchanged = labEnvelope(3, {
      sync: { syncVersion: 1, baseSyncVersion: 0, updatedAt: iso(10) }
    });
    const store = new ReadOnlyLabWorkLogStore([currentUpdate, currentUnchanged]);
    const planner = new LabWorkLogImportPlanner(store);

    const summary = await planner.dryRun({ labWorkLogs: [labEnvelope(1), incomingUpdate, incomingUnchanged] });

    expect(summary).toMatchObject({
      source: "lab_work_log_import",
      sourceType: "projected_lab_work_logs",
      contractVersion: 1,
      recordsFound: 3,
      accepted: 3,
      newRows: 1,
      updates: 1,
      unchanged: 1,
      conflicts: 0,
      excludedFields: 0,
      rejectionReasons: {
        duplicateStableId: 0,
        invalidEnvelope: 0,
        stableIdMismatch: 0,
        excludedFieldPresent: 0,
        backendNewerOrArchived: 0,
        sameTimestampConflict: 0
      },
      skipped: 0,
      committed: false
    });
    expect(store.saveCalls).toBe(0);
    const serialized = JSON.stringify(summary);
    expect(serialized).not.toContain("SYNTHETIC, S8001");
    expect(serialized).not.toContain("Synthetic Lab Doctor");
    expect(serialized).not.toContain(uuid(1));
  });

  it("skips duplicate, excluded, invalid, and stable-id mismatch rows without echoing raw values", async () => {
    const duplicate = labEnvelope(1, { record: { doctorName: "Duplicate Synthetic Doctor" } });
    const excluded = {
      ...labEnvelope(2),
      record: {
        ...labEnvelope(2).record,
        instructionNote: "Synthetic note excluded from web import",
        cardPhotoRelativePath: "synthetic-lab-card.jpg",
        imageFilenames: ["synthetic-lab-image.jpg"]
      }
    };
    const invalid = {
      ...labEnvelope(3),
      record: {
        ...labEnvelope(3).record,
        status: "not-a-status"
      }
    };
    const mismatch = {
      ...labEnvelope(4),
      sync: {
        ...labEnvelope(4).sync,
        stableId: uuid(44)
      }
    };
    const invalidSource = {
      ...labEnvelope(5),
      record: {
        ...labEnvelope(5).record,
        source: "not-in-house-lab"
      }
    };
    const nullItem = null;
    const stringItem = "not-an-object";
    const missingRecord = { sync: labEnvelope(9).sync };
    const missingSync = { record: labEnvelope(10).record };
    const invalidDate = {
      ...labEnvelope(6),
      record: {
        ...labEnvelope(6).record,
        receivedAt: "not-a-date"
      }
    };
    const invalidUuid = {
      ...labEnvelope(7),
      record: {
        ...labEnvelope(7).record,
        id: "not-a-uuid"
      },
      sync: {
        ...labEnvelope(7).sync,
        stableId: "not-a-uuid"
      }
    };
    const planner = new LabWorkLogImportPlanner(new ReadOnlyLabWorkLogStore());

    const summary = await planner.dryRun({
      labWorkLogs: [labEnvelope(1), duplicate, excluded, invalid, mismatch, invalidSource, invalidDate, invalidUuid, nullItem, stringItem, missingRecord, missingSync]
    });

    expect(summary).toMatchObject({
      recordsFound: 12,
      accepted: 1,
      newRows: 1,
      skipped: 11,
      excludedFields: 1,
      rejectionReasons: {
        duplicateStableId: 1,
        invalidEnvelope: 8,
        stableIdMismatch: 1,
        excludedFieldPresent: 1,
        backendNewerOrArchived: 0,
        sameTimestampConflict: 0
      },
      skippedBreakdown: {
        duplicates: 1,
        invalidEnvelope: 8,
        stableIdMismatch: 1,
        excludedFields: 1
      }
    });
    expect(summary.warnings).toContain("Duplicate lab work log rows were skipped.");
    expect(summary.warnings).toContain("Some lab work log rows contained excluded fields and were not imported.");
    expect(summary.warnings).toContain("Some lab work log rows were rejected because required projection fields were missing or invalid.");
    expect(summary.warnings).toContain("Some lab work log rows were rejected because record and sync stable IDs did not match.");
    const serialized = JSON.stringify(summary);
    expect(serialized).not.toContain("Duplicate Synthetic Doctor");
    expect(serialized).not.toContain("Synthetic note excluded from web import");
    expect(serialized).not.toContain("synthetic-lab-card.jpg");
    expect(serialized).not.toContain("synthetic-lab-image.jpg");
    expect(serialized).not.toContain(uuid(44));
    expect(serialized).not.toContain("not-a-uuid");
  });

  it("counts backend-newer and same-timestamp conflicts by category only", async () => {
    const currentNewer = labEnvelope(5, {
      record: { status: "onHold", updatedAt: iso(40) },
      sync: { syncVersion: 4, updatedAt: iso(40) }
    });
    const incomingOlder = labEnvelope(5, {
      record: { status: "inProgress", updatedAt: iso(20) },
      sync: { syncVersion: 2, baseSyncVersion: 2, updatedAt: iso(20) }
    });
    const currentSameTime = labEnvelope(6, {
      record: { status: "received", updatedAt: iso(50) },
      sync: { syncVersion: 2, updatedAt: iso(50) }
    });
    const incomingSameTime = labEnvelope(6, {
      record: { status: "inProgress", updatedAt: iso(50) },
      sync: { syncVersion: 3, baseSyncVersion: 2, updatedAt: iso(50) }
    });
    const currentDeleted = labEnvelope(7, {
      record: { status: "cancelled", updatedAt: iso(60) },
      sync: { syncVersion: 2, updatedAt: iso(60), deletedAt: iso(65) }
    });
    const incomingForDeleted = labEnvelope(7, {
      sync: { syncVersion: 3, baseSyncVersion: 2, updatedAt: iso(70) }
    });
    const currentOlderNoBaseVersion = labEnvelope(8, {
      record: { status: "completed", updatedAt: iso(80) },
      sync: { syncVersion: 2, updatedAt: iso(80) }
    });
    const incomingOlderNoBaseVersion = labEnvelope(8, {
      sync: { syncVersion: 3, baseSyncVersion: null, updatedAt: iso(70) }
    });

    const planner = new LabWorkLogImportPlanner(new ReadOnlyLabWorkLogStore([currentNewer, currentSameTime, currentDeleted, currentOlderNoBaseVersion]));

    const summary = await planner.dryRun({ labWorkLogs: [incomingOlder, incomingSameTime, incomingForDeleted, incomingOlderNoBaseVersion] });

    expect(summary).toMatchObject({
      recordsFound: 4,
      accepted: 0,
      conflicts: 4,
      conflictBreakdown: {
        backendNewerOrArchived: 3,
        sameTimestampConflict: 1
      },
      rejectionReasons: {
        backendNewerOrArchived: 3,
        sameTimestampConflict: 1
      },
      skipped: 0,
      committed: false
    });
    expect(summary.warnings).toContain("Some lab work log rows were skipped because the backend row is newer or already archived.");
    expect(summary.warnings).toContain("Some lab work log rows matched backend timestamps but contained different projected values.");
    expect(JSON.stringify(summary)).not.toContain("onHold");
    expect(JSON.stringify(summary)).not.toContain(uuid(5));
  });

  it("rejects non-projected payload shapes before planning", async () => {
    const planner = new LabWorkLogImportPlanner(new ReadOnlyLabWorkLogStore());

    await expect(planner.dryRun({ cdlCases: [] })).rejects.toMatchObject({
      code: "invalid_payload"
    } satisfies Partial<LabWorkLogImportPlannerError>);
    await expect(planner.dryRun({ labWorkLogs: Array.from({ length: 101 }, (_, index) => labEnvelope(index + 1)) })).rejects.toMatchObject({
      code: "oversized_batch"
    } satisfies Partial<LabWorkLogImportPlannerError>);
  });
});
