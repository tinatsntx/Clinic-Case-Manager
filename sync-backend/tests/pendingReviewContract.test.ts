import { describe, expect, it } from "vitest";
import {
  pendingReviewBatchSchema,
  pendingReviewItemSchema,
  pendingReviewResolutionRequestSchema
} from "../src/validation/pendingReview";

// ─── Helpers ─────────────────────────────────────────────────────────────────

function uuid(number: number): string {
  return `00000000-0000-0000-0000-${number.toString().padStart(12, "0")}`;
}

function iso(minutes: number): string {
  return new Date(Date.UTC(2026, 5, 10, 13, minutes, 0)).toISOString();
}

function syntheticItem(overrides: Record<string, unknown> = {}) {
  return {
    stableId: uuid(1),
    conflictingFields: ["status", "receivedFromCdlAt"],
    serverSyncVersion: 4,
    clientBaseSyncVersion: 3,
    reason: "local_changes_pending",
    detectedAt: iso(45),
    deviceId: "synthetic-device-id",
    ...overrides
  };
}

function syntheticBatch(overrides: Record<string, unknown> = {}) {
  const itemOverrides = (overrides.items ?? undefined) as unknown[] | undefined;
  return {
    contractVersion: 1,
    recordType: "pendingReviewProjection",
    deviceId: "synthetic-device-id",
    capturedAt: iso(0),
    items: itemOverrides ?? [syntheticItem()],
    ...overrides
  };
}

function syntheticResolutionRequest(overrides: Record<string, unknown> = {}) {
  return {
    contractVersion: 1,
    recordType: "pendingReviewResolutionRequest",
    stableId: uuid(1),
    choice: "use-iphone",
    requestedAt: iso(5),
    requestedByUserId: "synthetic@example.invalid",
    ...overrides
  };
}

// ─── Item-level tests ─────────────────────────────────────────────────────────

describe("PendingReview item validation", () => {
  it("accepts a valid synthetic item with all projection fields", () => {
    const result = pendingReviewItemSchema.safeParse(syntheticItem());
    expect(result.success).toBe(true);
  });

  it("accepts nullable optional fields (serverSyncVersion, clientBaseSyncVersion, detectedAt, deviceId)", () => {
    const result = pendingReviewItemSchema.safeParse(
      syntheticItem({
        serverSyncVersion: null,
        clientBaseSyncVersion: null,
        detectedAt: null,
        deviceId: null
      })
    );
    expect(result.success).toBe(true);
  });

  it("accepts an empty conflictingFields array", () => {
    const result = pendingReviewItemSchema.safeParse(syntheticItem({ conflictingFields: [] }));
    expect(result.success).toBe(true);
  });

  it("rejects a non-UUID stableId", () => {
    expect(pendingReviewItemSchema.safeParse(syntheticItem({ stableId: "not-a-uuid" })).success).toBe(false);
    expect(pendingReviewItemSchema.safeParse(syntheticItem({ stableId: "" })).success).toBe(false);
    expect(pendingReviewItemSchema.safeParse(syntheticItem({ stableId: "SYNTHETIC, S0000" })).success).toBe(false);
  });

  it("rejects conflictingFields entries that look like field values (spaces, non-ASCII, long strings)", () => {
    // Spaces — looks like a patient identifier or display label
    expect(
      pendingReviewItemSchema.safeParse(syntheticItem({ conflictingFields: ["SYNTHETIC, S0000"] })).success
    ).toBe(false);

    // Spaces in a plain phrase
    expect(
      pendingReviewItemSchema.safeParse(syntheticItem({ conflictingFields: ["field with spaces"] })).success
    ).toBe(false);

    // Non-ASCII character
    expect(
      pendingReviewItemSchema.safeParse(syntheticItem({ conflictingFields: ["fieldNamé"] })).success
    ).toBe(false);

    // Leading digit (not a valid API field name)
    expect(
      pendingReviewItemSchema.safeParse(syntheticItem({ conflictingFields: ["1status"] })).success
    ).toBe(false);

    // Exceeds 120-character limit
    expect(
      pendingReviewItemSchema.safeParse(
        syntheticItem({ conflictingFields: ["a".repeat(121)] })
      ).success
    ).toBe(false);
  });

  it("rejects duplicate entries in conflictingFields", () => {
    expect(
      pendingReviewItemSchema.safeParse(
        syntheticItem({ conflictingFields: ["status", "status"] })
      ).success
    ).toBe(false);
  });

  it("accepts all known reason codes", () => {
    const knownCodes = [
      "local_changes_pending",
      "local_changes_pending_before_apply",
      "local_record_not_tracked",
      "local_record_missing_before_apply",
      "local_record_missing_after_previous_sync",
      "server_archive_waiting_for_local_review",
      "server_archived_untracked_local_record",
      "server_change_after_push",
      "server_archive_after_push",
      "invalid_case",
      "invalid_case_record"
    ];
    for (const reason of knownCodes) {
      expect(
        pendingReviewItemSchema.safeParse(syntheticItem({ reason })).success,
        `Expected reason code "${reason}" to be accepted`
      ).toBe(true);
    }
  });

  it("accepts dynamic invalid_case_record_<field> reason codes", () => {
    expect(pendingReviewItemSchema.safeParse(syntheticItem({ reason: "invalid_case_record_tooth" })).success).toBe(true);
    expect(pendingReviewItemSchema.safeParse(syntheticItem({ reason: "invalid_case_record_caseDate" })).success).toBe(true);
    expect(
      pendingReviewItemSchema.safeParse(syntheticItem({ reason: "invalid_case_record_providerName" })).success
    ).toBe(true);
  });

  it("rejects unknown or malformed reason codes", () => {
    expect(pendingReviewItemSchema.safeParse(syntheticItem({ reason: "unknown_reason" })).success).toBe(false);
    expect(pendingReviewItemSchema.safeParse(syntheticItem({ reason: "" })).success).toBe(false);
    expect(pendingReviewItemSchema.safeParse(syntheticItem({ reason: "LOCAL_CHANGES_PENDING" })).success).toBe(false);
    // Dynamic prefix with invalid field portion (space in field name)
    expect(pendingReviewItemSchema.safeParse(syntheticItem({ reason: "invalid_case_record_ field" })).success).toBe(false);
    // Dynamic prefix with empty field portion
    expect(pendingReviewItemSchema.safeParse(syntheticItem({ reason: "invalid_case_record_" })).success).toBe(false);
  });

  it("rejects excluded payload and value fields (strict mode)", () => {
    for (const field of [
      "recordPayload",
      "fieldValues",
      "caseDisplayLabel",
      "availableActions",
      "patientIdentifier",
      "instructionNote",
      "handoffNote",
      "rawReason"
    ]) {
      expect(
        pendingReviewItemSchema.safeParse(syntheticItem({ [field]: "excluded-value" })).success,
        `Expected extra field "${field}" to be rejected by strict mode`
      ).toBe(false);
    }
  });
});

// ─── Batch / push envelope tests ─────────────────────────────────────────────

describe("PendingReview batch (push envelope) validation", () => {
  it("accepts a valid synthetic batch with one item", () => {
    const result = pendingReviewBatchSchema.safeParse(syntheticBatch());
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.contractVersion).toBe(1);
      expect(result.data.recordType).toBe("pendingReviewProjection");
    }
  });

  it("accepts an empty items array (cleared queue signal)", () => {
    const result = pendingReviewBatchSchema.safeParse(syntheticBatch({ items: [] }));
    expect(result.success).toBe(true);
  });

  it("accepts a batch at the max limit of 50 items", () => {
    const items = Array.from({ length: 50 }, (_, index) =>
      syntheticItem({ stableId: uuid(index + 1) })
    );
    expect(pendingReviewBatchSchema.safeParse(syntheticBatch({ items })).success).toBe(true);
  });

  it("rejects a batch exceeding PENDING_REVIEW_SYNC_MAX_BATCH (50) items", () => {
    const items = Array.from({ length: 51 }, (_, index) =>
      syntheticItem({ stableId: uuid(index + 1) })
    );
    expect(pendingReviewBatchSchema.safeParse(syntheticBatch({ items })).success).toBe(false);
  });

  it("rejects wrong contractVersion or recordType", () => {
    expect(pendingReviewBatchSchema.safeParse(syntheticBatch({ contractVersion: 2 })).success).toBe(false);
    expect(
      pendingReviewBatchSchema.safeParse(syntheticBatch({ recordType: "labWorkLog" })).success
    ).toBe(false);
    expect(
      pendingReviewBatchSchema.safeParse(syntheticBatch({ recordType: "cdlCaseLog" })).success
    ).toBe(false);
  });

  it("rejects a missing or empty deviceId on the batch envelope", () => {
    expect(pendingReviewBatchSchema.safeParse(syntheticBatch({ deviceId: "" })).success).toBe(false);
    const { deviceId: _omit, ...withoutDeviceId } = syntheticBatch();
    expect(pendingReviewBatchSchema.safeParse(withoutDeviceId).success).toBe(false);
  });

  it("rejects an invalid capturedAt timestamp", () => {
    expect(pendingReviewBatchSchema.safeParse(syntheticBatch({ capturedAt: "not-a-date" })).success).toBe(false);
  });

  it("rejects extra fields on the batch envelope (strict mode)", () => {
    expect(
      pendingReviewBatchSchema.safeParse(syntheticBatch({ extraField: "forbidden" })).success
    ).toBe(false);
  });

  it("propagates item-level validation errors inside the batch", () => {
    const items = [syntheticItem({ stableId: "not-a-uuid" })];
    expect(pendingReviewBatchSchema.safeParse(syntheticBatch({ items })).success).toBe(false);
  });
});

// ─── Resolution request tests ─────────────────────────────────────────────────

describe("PendingReview resolution request validation", () => {
  it("accepts all three valid choice values", () => {
    for (const choice of ["use-iphone", "use-web", "leave-unresolved"]) {
      expect(
        pendingReviewResolutionRequestSchema.safeParse(syntheticResolutionRequest({ choice })).success,
        `Expected choice "${choice}" to be accepted`
      ).toBe(true);
    }
  });

  it("accepts a valid synthetic resolution request", () => {
    const result = pendingReviewResolutionRequestSchema.safeParse(syntheticResolutionRequest());
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.contractVersion).toBe(1);
      expect(result.data.recordType).toBe("pendingReviewResolutionRequest");
      expect(result.data.choice).toBe("use-iphone");
    }
  });

  it("rejects unknown choice values", () => {
    expect(
      pendingReviewResolutionRequestSchema.safeParse(syntheticResolutionRequest({ choice: "useIPhoneVersion" })).success
    ).toBe(false);
    expect(
      pendingReviewResolutionRequestSchema.safeParse(syntheticResolutionRequest({ choice: "use_iphone" })).success
    ).toBe(false);
    expect(
      pendingReviewResolutionRequestSchema.safeParse(syntheticResolutionRequest({ choice: "use-IPHONE" })).success
    ).toBe(false);
    expect(
      pendingReviewResolutionRequestSchema.safeParse(syntheticResolutionRequest({ choice: "skip" })).success
    ).toBe(false);
    expect(
      pendingReviewResolutionRequestSchema.safeParse(syntheticResolutionRequest({ choice: "" })).success
    ).toBe(false);
  });

  it("rejects a non-UUID stableId in the resolution request", () => {
    expect(
      pendingReviewResolutionRequestSchema.safeParse(syntheticResolutionRequest({ stableId: "not-a-uuid" })).success
    ).toBe(false);
  });

  it("rejects invalid requestedAt timestamps", () => {
    expect(
      pendingReviewResolutionRequestSchema.safeParse(syntheticResolutionRequest({ requestedAt: "not-a-date" })).success
    ).toBe(false);
  });

  it("rejects missing or empty requestedByUserId", () => {
    expect(
      pendingReviewResolutionRequestSchema.safeParse(syntheticResolutionRequest({ requestedByUserId: "" })).success
    ).toBe(false);
    const { requestedByUserId: _omit, ...withoutUserId } = syntheticResolutionRequest();
    expect(pendingReviewResolutionRequestSchema.safeParse(withoutUserId).success).toBe(false);
  });

  it("rejects wrong contractVersion or recordType", () => {
    expect(
      pendingReviewResolutionRequestSchema.safeParse(syntheticResolutionRequest({ contractVersion: 2 })).success
    ).toBe(false);
    expect(
      pendingReviewResolutionRequestSchema.safeParse(
        syntheticResolutionRequest({ recordType: "pendingReviewProjection" })
      ).success
    ).toBe(false);
  });

  it("rejects extra fields on the resolution request (strict mode)", () => {
    expect(
      pendingReviewResolutionRequestSchema.safeParse(
        syntheticResolutionRequest({ fieldValues: { status: "completed" } })
      ).success
    ).toBe(false);
    expect(
      pendingReviewResolutionRequestSchema.safeParse(
        syntheticResolutionRequest({ recordPayload: "forbidden" })
      ).success
    ).toBe(false);
  });
});
