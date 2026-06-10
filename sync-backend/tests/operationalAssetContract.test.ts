import { describe, expect, it } from "vitest";
import {
  operationalAssetBatchSchema,
  operationalAssetEnvelopeSchema
} from "../src/validation/operationalAsset";

function uuid(number: number): string {
  return `00000000-0000-0000-0000-${number.toString().padStart(12, "0")}`;
}

function iso(minutes: number): string {
  return new Date(Date.UTC(2026, 5, 10, 13, minutes, 0)).toISOString();
}

// Minimal valid envelope factory. All nullable optional fields default to null.
function envelope(overrides: Record<string, unknown> = {}) {
  const id = uuid(1);
  const recordOverrides = (overrides.record ?? {}) as Record<string, unknown>;
  const syncOverrides = (overrides.sync ?? {}) as Record<string, unknown>;
  return {
    contractVersion: 1,
    recordType: "operationalAsset",
    record: {
      id,
      templateKey: "scanner-keyboard-wedge",
      name: "Synthetic Scanner",
      categoryKey: "scanner",
      statusKey: "active",
      manufacturer: null,
      modelName: null,
      serialNumber: null,
      assetTag: null,
      location: null,
      systemURL: null,
      vendorName: null,
      installedAt: null,
      calibrationDueAt: null,
      preventiveMaintenanceDueAt: null,
      serviceFollowUpAt: null,
      warrantyExpiresAt: null,
      licenseRenewsAt: null,
      recordReviewDueAt: null,
      serviceTicketReference: null,
      repeatedIssueCount: 0,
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

// ──────────────────────────────────────────────────────────────────────────────
// Happy path
// ──────────────────────────────────────────────────────────────────────────────

describe("OperationalAsset sync contract validation", () => {
  it("accepts the synthetic minimal envelope from the contract sample", () => {
    const parsed = operationalAssetEnvelopeSchema.safeParse(envelope());

    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.recordType).toBe("operationalAsset");
      expect(parsed.data.contractVersion).toBe(1);
      expect(parsed.data.record.name).toBe("Synthetic Scanner");
      expect(parsed.data.record.categoryKey).toBe("scanner");
      expect(parsed.data.record.statusKey).toBe("active");
      expect(parsed.data.record.repeatedIssueCount).toBe(0);
      // Excluded free-text fields must not appear on parsed output
      expect((parsed.data.record as Record<string, unknown>).serviceContact).toBeUndefined();
      expect((parsed.data.record as Record<string, unknown>).internalOwner).toBeUndefined();
      expect((parsed.data.record as Record<string, unknown>).billingOwner).toBeUndefined();
      expect((parsed.data.record as Record<string, unknown>).backupOwner).toBeUndefined();
      expect((parsed.data.record as Record<string, unknown>).repeatedIssueSummary).toBeUndefined();
      expect((parsed.data.record as Record<string, unknown>).notes).toBeUndefined();
    }
  });

  it("accepts all valid categoryKey values", () => {
    const validCategories = [
      "scanner",
      "labEquipment",
      "millingPrinting",
      "imaging",
      "softwareLicense",
      "operationalSystem",
      "other"
    ] as const;
    for (const categoryKey of validCategories) {
      expect(
        operationalAssetEnvelopeSchema.safeParse(envelope({ record: { categoryKey } })).success,
        `categoryKey "${categoryKey}" should be accepted`
      ).toBe(true);
    }
  });

  it("accepts all valid statusKey values", () => {
    for (const statusKey of ["active", "monitorOnly", "inactive"] as const) {
      expect(
        operationalAssetEnvelopeSchema.safeParse(envelope({ record: { statusKey } })).success,
        `statusKey "${statusKey}" should be accepted`
      ).toBe(true);
    }
  });

  it("accepts a fully-populated envelope with all optional fields set", () => {
    const result = operationalAssetEnvelopeSchema.safeParse(
      envelope({
        record: {
          templateKey: "template-key-001",
          name: "Lab Centrifuge",
          categoryKey: "labEquipment",
          statusKey: "monitorOnly",
          manufacturer: "Synthetic Mfg",
          modelName: "Model X",
          serialNumber: "SN-0000001",
          assetTag: "TAG-001",
          location: "Lab Room 1",
          systemURL: "https://synthetic-vendor.example.test/asset/1",
          vendorName: "Synthetic Vendor",
          installedAt: iso(0),
          calibrationDueAt: iso(10),
          preventiveMaintenanceDueAt: iso(20),
          serviceFollowUpAt: iso(30),
          warrantyExpiresAt: iso(40),
          licenseRenewsAt: iso(50),
          recordReviewDueAt: iso(60),
          serviceTicketReference: "TICKET-0001",
          repeatedIssueCount: 3
        }
      })
    );
    expect(result.success).toBe(true);
  });

  it("accepts repeatedIssueCount of zero and positive integers", () => {
    expect(operationalAssetEnvelopeSchema.safeParse(envelope({ record: { repeatedIssueCount: 0 } })).success).toBe(true);
    expect(operationalAssetEnvelopeSchema.safeParse(envelope({ record: { repeatedIssueCount: 1 } })).success).toBe(true);
    expect(operationalAssetEnvelopeSchema.safeParse(envelope({ record: { repeatedIssueCount: 999 } })).success).toBe(true);
  });

  it("accepts a valid https systemURL", () => {
    expect(
      operationalAssetEnvelopeSchema.safeParse(
        envelope({ record: { systemURL: "https://synthetic-system.example.test/login" } })
      ).success
    ).toBe(true);
  });

  it("accepts null for all nullable optional fields", () => {
    const result = operationalAssetEnvelopeSchema.safeParse(
      envelope({
        record: {
          templateKey: null,
          manufacturer: null,
          modelName: null,
          serialNumber: null,
          assetTag: null,
          location: null,
          systemURL: null,
          vendorName: null,
          installedAt: null,
          calibrationDueAt: null,
          preventiveMaintenanceDueAt: null,
          serviceFollowUpAt: null,
          warrantyExpiresAt: null,
          licenseRenewsAt: null,
          recordReviewDueAt: null,
          serviceTicketReference: null
        }
      })
    );
    expect(result.success).toBe(true);
  });

  // ──────────────────────────────────────────────────────────────────────────────
  // Excluded free-text fields (phi-or-sensitive): each must fail strict parsing
  // ──────────────────────────────────────────────────────────────────────────────

  it("rejects explicitly excluded field: serviceContact", () => {
    expect(
      operationalAssetEnvelopeSchema.safeParse(
        envelope({ record: { serviceContact: "Synthetic Service Rep" } })
      ).success
    ).toBe(false);
  });

  it("rejects explicitly excluded field: internalOwner", () => {
    expect(
      operationalAssetEnvelopeSchema.safeParse(
        envelope({ record: { internalOwner: "Synthetic Staff Member" } })
      ).success
    ).toBe(false);
  });

  it("rejects explicitly excluded field: billingOwner", () => {
    expect(
      operationalAssetEnvelopeSchema.safeParse(
        envelope({ record: { billingOwner: "Synthetic Billing Contact" } })
      ).success
    ).toBe(false);
  });

  it("rejects explicitly excluded field: backupOwner", () => {
    expect(
      operationalAssetEnvelopeSchema.safeParse(
        envelope({ record: { backupOwner: "Synthetic Backup Contact" } })
      ).success
    ).toBe(false);
  });

  it("rejects explicitly excluded field: repeatedIssueSummary", () => {
    expect(
      operationalAssetEnvelopeSchema.safeParse(
        envelope({ record: { repeatedIssueSummary: "Synthetic issue description" } })
      ).success
    ).toBe(false);
  });

  it("rejects explicitly excluded field: notes", () => {
    expect(
      operationalAssetEnvelopeSchema.safeParse(
        envelope({ record: { notes: "Synthetic notes text" } })
      ).success
    ).toBe(false);
  });

  it("rejects any other unknown field on the record (strict schema)", () => {
    expect(
      operationalAssetEnvelopeSchema.safeParse(
        envelope({ record: { unknownExtraField: "surprise" } })
      ).success
    ).toBe(false);
  });

  // ──────────────────────────────────────────────────────────────────────────────
  // Envelope literals
  // ──────────────────────────────────────────────────────────────────────────────

  it("rejects contractVersion values other than 1", () => {
    expect(
      operationalAssetEnvelopeSchema.safeParse({ ...envelope(), contractVersion: 2 }).success
    ).toBe(false);
    expect(
      operationalAssetEnvelopeSchema.safeParse({ ...envelope(), contractVersion: 0 }).success
    ).toBe(false);
  });

  it("rejects recordType values other than operationalAsset", () => {
    expect(
      operationalAssetEnvelopeSchema.safeParse({ ...envelope(), recordType: "labWorkLog" }).success
    ).toBe(false);
    expect(
      operationalAssetEnvelopeSchema.safeParse({ ...envelope(), recordType: "doctorContact" }).success
    ).toBe(false);
    expect(
      operationalAssetEnvelopeSchema.safeParse({ ...envelope(), recordType: "patient" }).success
    ).toBe(false);
    expect(
      operationalAssetEnvelopeSchema.safeParse({ ...envelope(), recordType: "taskItem" }).success
    ).toBe(false);
  });

  // ──────────────────────────────────────────────────────────────────────────────
  // Enum validation
  // ──────────────────────────────────────────────────────────────────────────────

  it("rejects unknown categoryKey values", () => {
    for (const bad of ["equipment", "medical", "Scanner", "LAB_EQUIPMENT", ""]) {
      expect(
        operationalAssetEnvelopeSchema.safeParse(envelope({ record: { categoryKey: bad } })).success,
        `categoryKey "${bad}" should be rejected`
      ).toBe(false);
    }
  });

  it("rejects unknown statusKey values", () => {
    for (const bad of ["enabled", "disabled", "Active", "INACTIVE", ""]) {
      expect(
        operationalAssetEnvelopeSchema.safeParse(envelope({ record: { statusKey: bad } })).success,
        `statusKey "${bad}" should be rejected`
      ).toBe(false);
    }
  });

  // ──────────────────────────────────────────────────────────────────────────────
  // systemURL validation
  // ──────────────────────────────────────────────────────────────────────────────

  it("rejects http (non-https) systemURL", () => {
    expect(
      operationalAssetEnvelopeSchema.safeParse(
        envelope({ record: { systemURL: "http://synthetic-system.example.test/login" } })
      ).success
    ).toBe(false);
  });

  it("rejects malformed or non-URL systemURL values", () => {
    for (const bad of ["not-a-url", "ftp://example.test", "httpsfoo", "//example.test"]) {
      expect(
        operationalAssetEnvelopeSchema.safeParse(envelope({ record: { systemURL: bad } })).success,
        `systemURL "${bad}" should be rejected`
      ).toBe(false);
    }
  });

  it("rejects systemURL exceeding 500 chars", () => {
    const longUrl = `https://synthetic.example.test/${"a".repeat(490)}`;
    expect(longUrl.length).toBeGreaterThan(500);
    expect(
      operationalAssetEnvelopeSchema.safeParse(envelope({ record: { systemURL: longUrl } })).success
    ).toBe(false);
  });

  // ──────────────────────────────────────────────────────────────────────────────
  // repeatedIssueCount validation
  // ──────────────────────────────────────────────────────────────────────────────

  it("rejects negative repeatedIssueCount", () => {
    expect(
      operationalAssetEnvelopeSchema.safeParse(envelope({ record: { repeatedIssueCount: -1 } })).success
    ).toBe(false);
  });

  it("rejects non-integer repeatedIssueCount", () => {
    expect(
      operationalAssetEnvelopeSchema.safeParse(envelope({ record: { repeatedIssueCount: 1.5 } })).success
    ).toBe(false);
    expect(
      operationalAssetEnvelopeSchema.safeParse(envelope({ record: { repeatedIssueCount: "2" } })).success
    ).toBe(false);
  });

  // ──────────────────────────────────────────────────────────────────────────────
  // String length limits
  // ──────────────────────────────────────────────────────────────────────────────

  it("rejects name exceeding 200 chars", () => {
    expect(
      operationalAssetEnvelopeSchema.safeParse(
        envelope({ record: { name: "A".repeat(201) } })
      ).success
    ).toBe(false);
  });

  it("rejects templateKey exceeding 120 chars", () => {
    expect(
      operationalAssetEnvelopeSchema.safeParse(
        envelope({ record: { templateKey: "t".repeat(121) } })
      ).success
    ).toBe(false);
  });

  it("rejects serialNumber exceeding 120 chars", () => {
    expect(
      operationalAssetEnvelopeSchema.safeParse(
        envelope({ record: { serialNumber: "S".repeat(121) } })
      ).success
    ).toBe(false);
  });

  it("rejects serviceTicketReference exceeding 120 chars", () => {
    expect(
      operationalAssetEnvelopeSchema.safeParse(
        envelope({ record: { serviceTicketReference: "T".repeat(121) } })
      ).success
    ).toBe(false);
  });

  it("rejects name that is empty or blank", () => {
    expect(
      operationalAssetEnvelopeSchema.safeParse(envelope({ record: { name: "" } })).success
    ).toBe(false);
    expect(
      operationalAssetEnvelopeSchema.safeParse(envelope({ record: { name: "   " } })).success
    ).toBe(false);
  });

  // ──────────────────────────────────────────────────────────────────────────────
  // ISO date field validation
  // ──────────────────────────────────────────────────────────────────────────────

  it("rejects malformed ISO dates on required createdAt / updatedAt", () => {
    expect(
      operationalAssetEnvelopeSchema.safeParse(envelope({ record: { createdAt: "not-a-date" } })).success
    ).toBe(false);
    expect(
      operationalAssetEnvelopeSchema.safeParse(envelope({ record: { updatedAt: "2026/06/10" } })).success
    ).toBe(false);
  });

  it("rejects malformed ISO dates on nullable due-date fields", () => {
    const badDate = "June 10 2026";
    for (const field of [
      "installedAt",
      "calibrationDueAt",
      "preventiveMaintenanceDueAt",
      "serviceFollowUpAt",
      "warrantyExpiresAt",
      "licenseRenewsAt",
      "recordReviewDueAt"
    ]) {
      expect(
        operationalAssetEnvelopeSchema.safeParse(envelope({ record: { [field]: badDate } })).success,
        `${field} "${badDate}" should be rejected`
      ).toBe(false);
    }
  });

  it("accepts valid ISO dates on all nullable due-date fields", () => {
    const validDate = iso(0);
    for (const field of [
      "installedAt",
      "calibrationDueAt",
      "preventiveMaintenanceDueAt",
      "serviceFollowUpAt",
      "warrantyExpiresAt",
      "licenseRenewsAt",
      "recordReviewDueAt"
    ]) {
      expect(
        operationalAssetEnvelopeSchema.safeParse(envelope({ record: { [field]: validDate } })).success,
        `${field} "${validDate}" should be accepted`
      ).toBe(true);
    }
  });

  // ──────────────────────────────────────────────────────────────────────────────
  // stableId / record.id cross-check
  // ──────────────────────────────────────────────────────────────────────────────

  it("enforces record.id === sync.stableId", () => {
    expect(
      operationalAssetEnvelopeSchema.safeParse(
        envelope({ sync: { stableId: uuid(2) } })
      ).success
    ).toBe(false);
  });

  // ──────────────────────────────────────────────────────────────────────────────
  // sync metadata
  // ──────────────────────────────────────────────────────────────────────────────

  it("rejects invalid updateSource values", () => {
    expect(
      operationalAssetEnvelopeSchema.safeParse(
        envelope({ sync: { updateSource: "seed" } })
      ).success
    ).toBe(false);
    expect(
      operationalAssetEnvelopeSchema.safeParse(
        envelope({ sync: { updateSource: "manual" } })
      ).success
    ).toBe(false);
  });

  it("accepts all valid updateSource values", () => {
    for (const updateSource of [
      "iphone",
      "web",
      "backend-import",
      "admin-repair",
      "backup-restore"
    ] as const) {
      expect(
        operationalAssetEnvelopeSchema.safeParse(
          envelope({ sync: { updateSource } })
        ).success,
        `updateSource "${updateSource}" should be accepted`
      ).toBe(true);
    }
  });

  // ──────────────────────────────────────────────────────────────────────────────
  // Batch schema
  // ──────────────────────────────────────────────────────────────────────────────

  it("caps operational asset batches at fifty rows and requires at least one", () => {
    // Single row: accepted
    expect(
      operationalAssetBatchSchema.safeParse({ operationalAssets: [envelope()] }).success
    ).toBe(true);

    // Empty array: rejected
    expect(
      operationalAssetBatchSchema.safeParse({ operationalAssets: [] }).success
    ).toBe(false);

    // 51 rows: rejected
    expect(
      operationalAssetBatchSchema.safeParse({
        operationalAssets: Array.from({ length: 51 }, (_, index) =>
          envelope({
            record: { id: uuid(index + 1) },
            sync: { stableId: uuid(index + 1) }
          })
        )
      }).success
    ).toBe(false);

    // 50 rows: accepted
    expect(
      operationalAssetBatchSchema.safeParse({
        operationalAssets: Array.from({ length: 50 }, (_, index) =>
          envelope({
            record: { id: uuid(index + 1) },
            sync: { stableId: uuid(index + 1) }
          })
        )
      }).success
    ).toBe(true);
  });

  it("rejects unknown fields on the batch envelope (strict schema)", () => {
    expect(
      operationalAssetBatchSchema.safeParse({
        operationalAssets: [envelope()],
        extraField: true
      }).success
    ).toBe(false);
  });
});
