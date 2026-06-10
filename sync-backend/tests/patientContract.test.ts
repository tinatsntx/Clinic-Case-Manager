import { describe, expect, it } from "vitest";
import { patientBatchSchema, patientEnvelopeSchema } from "../src/validation/patient";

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
    recordType: "patient",
    record: {
      id,
      last4: "0001",
      riskLevel: "low",
      displayKey: "SYNTHETIC, S0001",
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

describe("Patient row contract validation", () => {
  it("accepts the synthetic patient envelope", () => {
    const parsed = patientEnvelopeSchema.safeParse(envelope());

    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.recordType).toBe("patient");
      expect(parsed.data.record.last4).toBe("0001");
      expect(parsed.data.record.riskLevel).toBe("low");
      expect(parsed.data.record.displayKey).toBe("SYNTHETIC, S0001");
      // PHI fields must not appear on the parsed output
      expect((parsed.data.record as Record<string, unknown>).fullName).toBeUndefined();
      expect((parsed.data.record as Record<string, unknown>).firstName).toBeUndefined();
      expect((parsed.data.record as Record<string, unknown>).lastName).toBeUndefined();
      expect((parsed.data.record as Record<string, unknown>).dateOfBirth).toBeUndefined();
      expect((parsed.data.record as Record<string, unknown>).phone).toBeUndefined();
      expect((parsed.data.record as Record<string, unknown>).email).toBeUndefined();
      expect((parsed.data.record as Record<string, unknown>).insurance).toBeUndefined();
    }
  });

  it("accepts all valid riskLevel enum values", () => {
    for (const level of ["low", "medium", "high"]) {
      expect(
        patientEnvelopeSchema.safeParse(envelope({ record: { riskLevel: level } })).success,
        `riskLevel "${level}" should be accepted`
      ).toBe(true);
    }
  });

  it("rejects unknown riskLevel values", () => {
    for (const bad of ["critical", "none", "LOW", ""]) {
      expect(
        patientEnvelopeSchema.safeParse(envelope({ record: { riskLevel: bad } })).success,
        `riskLevel "${bad}" should be rejected`
      ).toBe(false);
    }
  });

  // Identity ceiling test: the explicitly excluded PHI fields must be rejected by the strict schema.
  // A fixture containing fullName/dateOfBirth/phone keys must fail parsing.
  it("rejects explicitly excluded PHI fields -- fullName, dateOfBirth, phone, email, insurance, firstName, lastName", () => {
    const phiFields: Record<string, unknown> = {
      fullName: "Synthetic Lastname",
      dateOfBirth: "1990-01-01",
      phone: "+10000000000",
      email: "patient@example.test",
      insurance: "Synthetic Plan",
      firstName: "Synthetic",
      lastName: "Lastname"
    };

    // Test each individually to produce clear failure messages
    for (const [fieldName, fieldValue] of Object.entries(phiFields)) {
      expect(
        patientEnvelopeSchema.safeParse(envelope({ record: { [fieldName]: fieldValue } })).success,
        `PHI field "${fieldName}" should be rejected by strict schema`
      ).toBe(false);
    }

    // Also test a fixture containing ALL excluded keys at once (mirrors the contract example)
    const allExcluded = {
      ...phiFields
    };
    expect(
      patientEnvelopeSchema.safeParse(envelope({ record: allExcluded })).success
    ).toBe(false);
  });

  it("rejects unknown fields on record (strict schema)", () => {
    expect(
      patientEnvelopeSchema.safeParse(envelope({ record: { unknownField: "surprise" } })).success
    ).toBe(false);
  });

  it("enforces record.id === sync.stableId", () => {
    expect(
      patientEnvelopeSchema.safeParse(envelope({ sync: { stableId: uuid(2) } })).success
    ).toBe(false);
  });

  it("rejects invalid contractVersion and recordType literals", () => {
    expect(
      patientEnvelopeSchema.safeParse({ ...envelope(), contractVersion: 2 }).success
    ).toBe(false);
    expect(
      patientEnvelopeSchema.safeParse({ ...envelope(), recordType: "labWorkLog" }).success
    ).toBe(false);
    expect(
      patientEnvelopeSchema.safeParse({ ...envelope(), recordType: "doctorContact" }).success
    ).toBe(false);
    expect(
      patientEnvelopeSchema.safeParse({ ...envelope(), recordType: "taskItem" }).success
    ).toBe(false);
  });

  it("rejects invalid updateSource values", () => {
    expect(
      patientEnvelopeSchema.safeParse(envelope({ sync: { updateSource: "seed" } })).success
    ).toBe(false);
    expect(
      patientEnvelopeSchema.safeParse(envelope({ sync: { updateSource: "manual" } })).success
    ).toBe(false);
  });

  it("rejects malformed ISO dates", () => {
    expect(
      patientEnvelopeSchema.safeParse(envelope({ record: { createdAt: "not-a-date" } })).success
    ).toBe(false);
    expect(
      patientEnvelopeSchema.safeParse(envelope({ record: { updatedAt: "2026/06/10" } })).success
    ).toBe(false);
  });

  it("validates last4 trimming, min, and max length", () => {
    // Missing last4
    expect(
      patientEnvelopeSchema.safeParse(envelope({ record: { last4: undefined } })).success
    ).toBe(false);
    // Empty string (below min 1 after trim)
    expect(
      patientEnvelopeSchema.safeParse(envelope({ record: { last4: "   " } })).success
    ).toBe(false);
    // Too long -- max 10 chars
    expect(
      patientEnvelopeSchema.safeParse(envelope({ record: { last4: "12345678901" } })).success
    ).toBe(false);
    // Exactly 10 chars -- should be accepted
    expect(
      patientEnvelopeSchema.safeParse(envelope({ record: { last4: "1234567890" } })).success
    ).toBe(true);
  });

  it("validates displayKey trimming, min, and max length", () => {
    // Missing displayKey
    expect(
      patientEnvelopeSchema.safeParse(envelope({ record: { displayKey: undefined } })).success
    ).toBe(false);
    // Empty / whitespace only (below min 1 after trim)
    expect(
      patientEnvelopeSchema.safeParse(envelope({ record: { displayKey: "   " } })).success
    ).toBe(false);
    // Too long -- max 120 chars
    expect(
      patientEnvelopeSchema.safeParse(envelope({ record: { displayKey: "D".repeat(121) } })).success
    ).toBe(false);
    // Exactly 120 chars -- should be accepted
    expect(
      patientEnvelopeSchema.safeParse(envelope({ record: { displayKey: "D".repeat(120) } })).success
    ).toBe(true);
  });

  it("rejects displayKey containing newlines or control characters", () => {
    // newline (\n = char code 10)
    expect(
      patientEnvelopeSchema.safeParse(envelope({ record: { displayKey: "SMITH J1234\ninjected" } })).success
    ).toBe(false);
    // carriage return (\r = char code 13)
    expect(
      patientEnvelopeSchema.safeParse(envelope({ record: { displayKey: "SMITH J1234\rinjected" } })).success
    ).toBe(false);
    // tab (\t = char code 9)
    expect(
      patientEnvelopeSchema.safeParse(envelope({ record: { displayKey: "SMITH\tJ1234" } })).success
    ).toBe(false);
    // DEL (char code 127)
    expect(
      patientEnvelopeSchema.safeParse(envelope({ record: { displayKey: "SMITH J1234\x7f" } })).success
    ).toBe(false);
    // null byte (char code 0)
    expect(
      patientEnvelopeSchema.safeParse(envelope({ record: { displayKey: "SMITH J1234\x00" } })).success
    ).toBe(false);
  });

  it("caps patient batches at fifty rows and requires at least one", () => {
    expect(patientBatchSchema.safeParse({ patients: [envelope()] }).success).toBe(true);
    expect(patientBatchSchema.safeParse({ patients: [] }).success).toBe(false);
    // 51 rows must be rejected
    expect(
      patientBatchSchema.safeParse({
        patients: Array.from({ length: 51 }, (_, index) =>
          envelope({
            record: { id: uuid(index + 1) },
            sync: { stableId: uuid(index + 1) }
          })
        )
      }).success
    ).toBe(false);
    // 50 rows must be accepted
    expect(
      patientBatchSchema.safeParse({
        patients: Array.from({ length: 50 }, (_, index) =>
          envelope({
            record: { id: uuid(index + 1) },
            sync: { stableId: uuid(index + 1) }
          })
        )
      }).success
    ).toBe(true);
  });

  it("rejects unknown fields on the batch wrapper (strict schema)", () => {
    expect(
      patientBatchSchema.safeParse({ patients: [envelope()], extra: "nope" }).success
    ).toBe(false);
  });
});
