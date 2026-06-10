import { describe, expect, it } from "vitest";
import { taskItemBatchSchema, taskItemEnvelopeSchema } from "../src/validation/taskItem";

function uuid(number: number): string {
  return `00000000-0000-0000-0000-${number.toString().padStart(12, "0")}`;
}

function iso(minutes: number): string {
  return new Date(Date.UTC(2026, 5, 10, 13, minutes, 0)).toISOString();
}

function envelope(overrides: Record<string, unknown> = {}) {
  const id = uuid(1);
  const recordOverrides = (overrides.record ?? {}) as Record<string, unknown>;
  const syncOverrides = (overrides.sync ?? {}) as Record<string, unknown>;
  return {
    contractVersion: 1,
    recordType: "taskItem",
    record: {
      id,
      patientId: null,
      dueDate: null,
      status: "pending",
      createdAt: iso(0),
      updatedAt: iso(5),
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

describe("TaskItem row contract validation", () => {
  it("accepts the synthetic task item envelope", () => {
    const parsed = taskItemEnvelopeSchema.safeParse(envelope());

    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.recordType).toBe("taskItem");
      expect(parsed.data.record.status).toBe("pending");
      expect(parsed.data.record.patientId).toBeNull();
      expect(parsed.data.record.dueDate).toBeNull();
      // Excluded fields must not appear on the parsed output
      expect((parsed.data.record as Record<string, unknown>).title).toBeUndefined();
      expect((parsed.data.record as Record<string, unknown>).notes).toBeUndefined();
    }
  });

  it("accepts all valid status enum values", () => {
    for (const status of ["pending", "inProgress", "completed", "canceled"]) {
      const result = taskItemEnvelopeSchema.safeParse(envelope({ record: { status } }));
      expect(result.success, `status "${status}" should be accepted`).toBe(true);
    }
  });

  it("rejects unknown status enum values", () => {
    for (const bad of ["open", "done", "active", "PENDING", "Completed", ""]) {
      expect(
        taskItemEnvelopeSchema.safeParse(envelope({ record: { status: bad } })).success,
        `status "${bad}" should be rejected`
      ).toBe(false);
    }
  });

  it("accepts a valid patientId UUID and a null patientId", () => {
    const withPatient = taskItemEnvelopeSchema.safeParse(
      envelope({ record: { patientId: uuid(99) } })
    );
    expect(withPatient.success).toBe(true);
    if (withPatient.success) {
      expect(withPatient.data.record.patientId).toBe(uuid(99));
    }

    const noPatient = taskItemEnvelopeSchema.safeParse(
      envelope({ record: { patientId: null } })
    );
    expect(noPatient.success).toBe(true);
  });

  it("rejects a non-UUID patientId string", () => {
    expect(
      taskItemEnvelopeSchema.safeParse(envelope({ record: { patientId: "not-a-uuid" } })).success
    ).toBe(false);
    expect(
      taskItemEnvelopeSchema.safeParse(envelope({ record: { patientId: "12345" } })).success
    ).toBe(false);
  });

  it("accepts a valid ISO dueDate and a null dueDate", () => {
    const withDue = taskItemEnvelopeSchema.safeParse(
      envelope({ record: { dueDate: iso(30) } })
    );
    expect(withDue.success).toBe(true);
    if (withDue.success) {
      expect(withDue.data.record.dueDate).toBe(iso(30));
    }

    const noDue = taskItemEnvelopeSchema.safeParse(
      envelope({ record: { dueDate: null } })
    );
    expect(noDue.success).toBe(true);
  });

  it("rejects malformed dueDate values", () => {
    for (const bad of ["not-a-date", "2026/06/10", "June 10 2026", ""]) {
      expect(
        taskItemEnvelopeSchema.safeParse(envelope({ record: { dueDate: bad } })).success,
        `dueDate "${bad}" should be rejected`
      ).toBe(false);
    }
  });

  it("rejects malformed ISO dates in createdAt and updatedAt", () => {
    expect(
      taskItemEnvelopeSchema.safeParse(envelope({ record: { createdAt: "not-a-date" } })).success
    ).toBe(false);
    expect(
      taskItemEnvelopeSchema.safeParse(envelope({ record: { updatedAt: "2026/06/10" } })).success
    ).toBe(false);
  });

  it("rejects explicitly excluded fields: title and notes (free-text PHI risk)", () => {
    // A fixture with title present must fail strict parsing
    expect(
      taskItemEnvelopeSchema.safeParse(
        envelope({ record: { title: "Follow up on lab results" } })
      ).success
    ).toBe(false);

    // A fixture with notes present must fail strict parsing
    expect(
      taskItemEnvelopeSchema.safeParse(
        envelope({ record: { notes: "Patient seems anxious" } })
      ).success
    ).toBe(false);

    // Both title and notes together must also fail
    expect(
      taskItemEnvelopeSchema.safeParse(
        envelope({ record: { title: "Some task title", notes: "Some clinical note" } })
      ).success
    ).toBe(false);
  });

  it("rejects unknown fields on record (strict schema)", () => {
    expect(
      taskItemEnvelopeSchema.safeParse(envelope({ record: { unknownField: "surprise" } })).success
    ).toBe(false);
  });

  it("enforces record.id === sync.stableId", () => {
    expect(
      taskItemEnvelopeSchema.safeParse(envelope({ sync: { stableId: uuid(2) } })).success
    ).toBe(false);
  });

  it("rejects invalid contractVersion and recordType literals", () => {
    expect(
      taskItemEnvelopeSchema.safeParse({ ...envelope(), contractVersion: 2 }).success
    ).toBe(false);
    expect(
      taskItemEnvelopeSchema.safeParse({ ...envelope(), recordType: "labWorkLog" }).success
    ).toBe(false);
    expect(
      taskItemEnvelopeSchema.safeParse({ ...envelope(), recordType: "doctorContact" }).success
    ).toBe(false);
    expect(
      taskItemEnvelopeSchema.safeParse({ ...envelope(), recordType: "patient" }).success
    ).toBe(false);
  });

  it("rejects invalid updateSource values", () => {
    expect(
      taskItemEnvelopeSchema.safeParse(envelope({ sync: { updateSource: "seed" } })).success
    ).toBe(false);
    expect(
      taskItemEnvelopeSchema.safeParse(envelope({ sync: { updateSource: "manual" } })).success
    ).toBe(false);
  });

  it("caps task item batches at fifty rows and requires at least one", () => {
    expect(taskItemBatchSchema.safeParse({ taskItems: [envelope()] }).success).toBe(true);
    expect(taskItemBatchSchema.safeParse({ taskItems: [] }).success).toBe(false);

    // 51 rows must be rejected
    expect(
      taskItemBatchSchema.safeParse({
        taskItems: Array.from({ length: 51 }, (_, index) =>
          envelope({
            record: { id: uuid(index + 1) },
            sync: { stableId: uuid(index + 1) }
          })
        )
      }).success
    ).toBe(false);

    // 50 rows must be accepted
    expect(
      taskItemBatchSchema.safeParse({
        taskItems: Array.from({ length: 50 }, (_, index) =>
          envelope({
            record: { id: uuid(index + 1) },
            sync: { stableId: uuid(index + 1) }
          })
        )
      }).success
    ).toBe(true);
  });

  it("accepts a completed task with a patientId and a dueDate", () => {
    const result = taskItemEnvelopeSchema.safeParse(
      envelope({
        record: {
          patientId: uuid(42),
          dueDate: iso(60),
          status: "completed"
        }
      })
    );
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.record.status).toBe("completed");
      expect(result.data.record.patientId).toBe(uuid(42));
      expect(result.data.record.dueDate).toBe(iso(60));
    }
  });

  it("accepts a deleted task envelope (deletedAt non-null)", () => {
    const result = taskItemEnvelopeSchema.safeParse(
      envelope({ sync: { deletedAt: iso(10) } })
    );
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.sync.deletedAt).toBe(iso(10));
    }
  });

  it("rejects a batch with unknown top-level keys (strict schema)", () => {
    expect(
      taskItemBatchSchema.safeParse({ taskItems: [envelope()], extraKey: "bad" }).success
    ).toBe(false);
  });
});
