import { describe, expect, it } from "vitest";
import { doctorContactBatchSchema, doctorContactEnvelopeSchema } from "../src/validation/doctorContact";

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
    recordType: "doctorContact",
    record: {
      id,
      doctorDisplayName: "Dr Synthetic",
      emailTo: "synthetic-doctor@example.test",
      emailCC: null,
      sendDailyReport: true,
      preferredTimezone: "America/Chicago",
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

describe("DoctorContact row contract validation", () => {
  it("accepts the synthetic doctor contact envelope", () => {
    const parsed = doctorContactEnvelopeSchema.safeParse(envelope());

    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.recordType).toBe("doctorContact");
      expect(parsed.data.record.emailTo).toBe("synthetic-doctor@example.test");
      expect(parsed.data.record.emailCC).toBeNull();
      expect(parsed.data.record.sendDailyReport).toBe(true);
      expect(parsed.data.record.preferredTimezone).toBe("America/Chicago");
      // Excluded fields must not appear on the parsed output
      expect((parsed.data.record as Record<string, unknown>).name).toBeUndefined();
      expect((parsed.data.record as Record<string, unknown>).phone).toBeUndefined();
    }
  });

  it("accepts a valid emailCC and null preferredTimezone", () => {
    const result = doctorContactEnvelopeSchema.safeParse(
      envelope({ record: { emailCC: "synthetic-cc@example.test", preferredTimezone: null } })
    );
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.record.emailCC).toBe("synthetic-cc@example.test");
      expect(result.data.record.preferredTimezone).toBeNull();
    }
  });

  it("rejects unknown fields on record (strict schema)", () => {
    expect(
      doctorContactEnvelopeSchema.safeParse(envelope({ record: { unknownField: "surprise" } })).success
    ).toBe(false);
  });

  it("rejects explicitly excluded fields: name and phone", () => {
    expect(
      doctorContactEnvelopeSchema.safeParse(envelope({ record: { name: "Dr Synthetic" } })).success
    ).toBe(false);
    expect(
      doctorContactEnvelopeSchema.safeParse(envelope({ record: { phone: "+10000000000" } })).success
    ).toBe(false);
  });

  it("requires the doctor display name join key", () => {
    const missing = doctorContactEnvelopeSchema.safeParse(envelope({ record: { doctorDisplayName: undefined } }));
    expect(missing.success).toBe(false);
    const blank = doctorContactEnvelopeSchema.safeParse(envelope({ record: { doctorDisplayName: "   " } }));
    expect(blank.success).toBe(false);
    const tooLong = doctorContactEnvelopeSchema.safeParse(envelope({ record: { doctorDisplayName: "D".repeat(161) } }));
    expect(tooLong.success).toBe(false);
  });

  it("rejects malformed emailTo values", () => {
    for (const bad of ["not-an-email", "missing-at.com", "@nodomain", "space in@email.com", ""]) {
      expect(
        doctorContactEnvelopeSchema.safeParse(envelope({ record: { emailTo: bad } })).success,
        `emailTo "${bad}" should be rejected`
      ).toBe(false);
    }
  });

  it("rejects malformed emailCC values when non-null", () => {
    for (const bad of ["not-an-email", "missing-at.com", "@nodomain"]) {
      expect(
        doctorContactEnvelopeSchema.safeParse(envelope({ record: { emailCC: bad } })).success,
        `emailCC "${bad}" should be rejected`
      ).toBe(false);
    }
  });

  it("rejects emailTo or emailCC exceeding 200 chars", () => {
    const longEmail = `${"a".repeat(190)}@example.test`;
    expect(longEmail.length).toBeGreaterThan(200);
    expect(
      doctorContactEnvelopeSchema.safeParse(envelope({ record: { emailTo: longEmail } })).success
    ).toBe(false);
    expect(
      doctorContactEnvelopeSchema.safeParse(envelope({ record: { emailCC: longEmail } })).success
    ).toBe(false);
  });

  it("rejects invalid IANA timezone identifiers", () => {
    for (const bad of ["EST", "UTC", "us/central", "Not/A!Timezone", "America/New_York/Extra/Segment/Too/Long"]) {
      expect(
        doctorContactEnvelopeSchema.safeParse(envelope({ record: { preferredTimezone: bad } })).success,
        `preferredTimezone "${bad}" should be rejected`
      ).toBe(false);
    }
  });

  it("accepts well-formed IANA timezone identifiers", () => {
    for (const tz of ["America/Chicago", "America/New_York", "Europe/London", "Asia/Tokyo", "US/Pacific"]) {
      expect(
        doctorContactEnvelopeSchema.safeParse(envelope({ record: { preferredTimezone: tz } })).success,
        `preferredTimezone "${tz}" should be accepted`
      ).toBe(true);
    }
  });

  it("enforces record.id === sync.stableId", () => {
    expect(
      doctorContactEnvelopeSchema.safeParse(envelope({ sync: { stableId: uuid(2) } })).success
    ).toBe(false);
  });

  it("rejects invalid contractVersion and recordType literals", () => {
    expect(
      doctorContactEnvelopeSchema.safeParse({ ...envelope(), contractVersion: 2 }).success
    ).toBe(false);
    expect(
      doctorContactEnvelopeSchema.safeParse({ ...envelope(), recordType: "labWorkLog" }).success
    ).toBe(false);
    expect(
      doctorContactEnvelopeSchema.safeParse({ ...envelope(), recordType: "patient" }).success
    ).toBe(false);
  });

  it("rejects invalid updateSource values", () => {
    expect(
      doctorContactEnvelopeSchema.safeParse(envelope({ sync: { updateSource: "seed" } })).success
    ).toBe(false);
    expect(
      doctorContactEnvelopeSchema.safeParse(envelope({ sync: { updateSource: "manual" } })).success
    ).toBe(false);
  });

  it("rejects non-boolean sendDailyReport", () => {
    expect(
      doctorContactEnvelopeSchema.safeParse(envelope({ record: { sendDailyReport: "true" } })).success
    ).toBe(false);
    expect(
      doctorContactEnvelopeSchema.safeParse(envelope({ record: { sendDailyReport: 1 } })).success
    ).toBe(false);
  });

  it("rejects malformed ISO dates", () => {
    expect(
      doctorContactEnvelopeSchema.safeParse(envelope({ record: { createdAt: "not-a-date" } })).success
    ).toBe(false);
    expect(
      doctorContactEnvelopeSchema.safeParse(envelope({ record: { updatedAt: "2026/06/10" } })).success
    ).toBe(false);
  });

  it("caps doctor contact batches at fifty rows and requires at least one", () => {
    expect(doctorContactBatchSchema.safeParse({ doctorContacts: [envelope()] }).success).toBe(true);
    expect(doctorContactBatchSchema.safeParse({ doctorContacts: [] }).success).toBe(false);
    // 51 rows must be rejected
    expect(
      doctorContactBatchSchema.safeParse({
        doctorContacts: Array.from({ length: 51 }, (_, index) =>
          envelope({
            record: { id: uuid(index + 1) },
            sync: { stableId: uuid(index + 1) }
          })
        )
      }).success
    ).toBe(false);
    // 50 rows must be accepted
    expect(
      doctorContactBatchSchema.safeParse({
        doctorContacts: Array.from({ length: 50 }, (_, index) =>
          envelope({
            record: { id: uuid(index + 1) },
            sync: { stableId: uuid(index + 1) }
          })
        )
      }).success
    ).toBe(true);
  });
});
