import { describe, expect, it } from "vitest";
import { labWorkLogBatchSchema, labWorkLogEnvelopeSchema } from "../src/validation/labWorkLog";

function uuid(number: number): string {
  return `00000000-0000-0000-0000-${number.toString().padStart(12, "0")}`;
}

function iso(minutes: number): string {
  return new Date(Date.UTC(2026, 5, 8, 13, minutes, 0)).toISOString();
}

function envelope(overrides: Record<string, unknown> = {}) {
  const id = uuid(1);
  const recordOverrides = (overrides.record ?? {}) as Record<string, unknown>;
  const syncOverrides = (overrides.sync ?? {}) as Record<string, unknown>;
  return {
    contractVersion: 1,
    recordType: "labWorkLog",
    record: {
      id,
      source: "inHouseLab",
      status: "received",
      doctorName: "Synthetic Doctor",
      patientDisplayKey: "SYNTHETIC, S0000",
      taskTypeKeys: ["customTray"],
      primaryTaskTypeKey: "customTray",
      workUnitCount: 1,
      batchWorkCount: 1,
      receivedAt: iso(0),
      dueAt: iso(60),
      startedAt: null,
      pausedAt: null,
      completedAt: null,
      pausedDurationSeconds: 0,
      pauseIntervals: [],
      activeTaskStepKey: null,
      activeTaskStepStartedAt: null,
      autoResumeAt: null,
      taskStepTimings: [],
      linkedCDLCaseNumber: null,
      createdByTech: "Synthetic Tech",
      completedByTech: null,
      createdAt: iso(0),
      updatedAt: iso(5),
      isArchived: false,
      ...recordOverrides
    },
    sync: {
      stableId: id,
      syncVersion: 1,
      createdAt: iso(0),
      updatedAt: iso(5),
      deletedAt: null,
      lastSyncedAt: null,
      baseSyncVersion: 0,
      updateSource: "iphone",
      sourceDeviceId: "synthetic-device",
      updatedByUserId: null,
      conflict: null,
      ...syncOverrides
    }
  };
}

describe("LabWorkLog row contract validation", () => {
  it("accepts the synthetic row-level lab envelope", () => {
    const parsed = labWorkLogEnvelopeSchema.safeParse(envelope());

    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.recordType).toBe("labWorkLog");
      expect(parsed.data.record.source).toBe("inHouseLab");
      expect(parsed.data.record.instructionNote).toBeUndefined();
    }
  });

  it("validates all accepted lab statuses and rejects unknown statuses", () => {
    for (const status of ["received", "inProgress", "onHold", "sentOut", "completed", "cancelled"]) {
      expect(labWorkLogEnvelopeSchema.safeParse(envelope({ record: { status } })).success).toBe(true);
    }

    expect(labWorkLogEnvelopeSchema.safeParse(envelope({ record: { status: "late" } })).success).toBe(false);
  });

  it("requires stable ID equality, lab source, and valid ISO dates", () => {
    expect(labWorkLogEnvelopeSchema.safeParse(envelope({ sync: { stableId: uuid(2) } })).success).toBe(false);
    expect(labWorkLogEnvelopeSchema.safeParse(envelope({ record: { source: "cdl" } })).success).toBe(false);
    expect(labWorkLogEnvelopeSchema.safeParse(envelope({ record: { receivedAt: "not-a-date" } })).success).toBe(false);
  });

  it("rejects excluded or unknown full-backup fields", () => {
    for (const field of [
      "instructionNote",
      "cardPhotoRelativePath",
      "patientRecordID",
      "pauseIntervalRecords",
      "taskStepTimingRecords",
      "rawScanText",
      "ocrOutput",
      "images"
    ]) {
      expect(labWorkLogEnvelopeSchema.safeParse(envelope({ record: { [field]: "excluded" } })).success).toBe(false);
    }
  });

  it("validates typed pause intervals and task step timing against task keys", () => {
    const valid = envelope({
      record: {
        status: "inProgress",
        taskTypeKeys: ["customTray", "pourUpCase"],
        primaryTaskTypeKey: "customTray",
        startedAt: iso(1),
        pausedAt: iso(10),
        pausedDurationSeconds: 300,
        pauseIntervals: [{ startedAt: iso(5), endedAt: iso(10) }],
        activeTaskStepKey: "pourUpCase",
        activeTaskStepStartedAt: iso(12),
        taskStepTimings: [{ taskKey: "customTray", completedAt: iso(20), durationMinutes: 15 }]
      }
    });

    expect(labWorkLogEnvelopeSchema.safeParse(valid).success).toBe(true);
    expect(
      labWorkLogEnvelopeSchema.safeParse(
        envelope({ record: { pauseIntervals: [{ startedAt: iso(10), endedAt: iso(5) }] } })
      ).success
    ).toBe(false);
    expect(labWorkLogEnvelopeSchema.safeParse(envelope({ record: { primaryTaskTypeKey: "missingTask" } })).success).toBe(false);
    expect(labWorkLogEnvelopeSchema.safeParse(envelope({ record: { activeTaskStepKey: "customTray" } })).success).toBe(false);
    expect(
      labWorkLogEnvelopeSchema.safeParse(
        envelope({ record: { taskStepTimings: [{ taskKey: "missingTask", completedAt: iso(20), durationMinutes: 15 }] } })
      ).success
    ).toBe(false);
  });

  it("bounds arrays, counts, durations, and update source values", () => {
    expect(
      labWorkLogEnvelopeSchema.safeParse(
        envelope({ record: { taskTypeKeys: Array.from({ length: 11 }, (_, index) => `task${index}`) } })
      ).success
    ).toBe(false);
    expect(labWorkLogEnvelopeSchema.safeParse(envelope({ record: { taskTypeKeys: ["customTray", "customTray"] } })).success).toBe(false);
    expect(labWorkLogEnvelopeSchema.safeParse(envelope({ record: { workUnitCount: 0 } })).success).toBe(false);
    expect(labWorkLogEnvelopeSchema.safeParse(envelope({ record: { pausedDurationSeconds: -1 } })).success).toBe(false);
    expect(labWorkLogEnvelopeSchema.safeParse(envelope({ sync: { updateSource: "seed" } })).success).toBe(false);
  });

  it("caps lab row batches at one hundred rows", () => {
    expect(labWorkLogBatchSchema.safeParse({ labWorkLogs: [envelope()] }).success).toBe(true);
    expect(labWorkLogBatchSchema.safeParse({ labWorkLogs: [] }).success).toBe(false);
    expect(
      labWorkLogBatchSchema.safeParse({
        labWorkLogs: Array.from({ length: 101 }, (_, index) =>
          envelope({
            record: { id: uuid(index + 1) },
            sync: { stableId: uuid(index + 1) }
          })
        )
      }).success
    ).toBe(false);
  });
});
