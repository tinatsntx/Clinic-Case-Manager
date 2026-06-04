import { describe, expect, it } from "vitest";
import { isOpenCdlCase, isOverdueAtCdl } from "../domain/cdlCaseMetrics";
import type { CDLCaseSyncEnvelope } from "../types";

function makeCase(overrides: Partial<CDLCaseSyncEnvelope["record"]> = {}): CDLCaseSyncEnvelope {
  return {
    contractVersion: 1,
    recordType: "cdlCaseLog",
    record: {
      id: "00000000-0000-0000-0000-000000000101",
      caseDate: "2026-05-20T14:00:00.000Z",
      direction: "Outgoing",
      status: "at-CDL",
      providerName: "Synthetic Provider",
      patientIdentifier: "SYNTHETIC, S0000",
      caseType: "Crown",
      priority: "routine",
      labName: "CDL",
      doctorCaseId: null,
      digitalCase: false,
      deliveryMode: "walk-over",
      product: null,
      tooth: null,
      shade: null,
      shipDate: null,
      estimatedArrivalAtCdl: null,
      requestedReturnDate: null,
      nextWalkoverDate: null,
      sentToCdlAt: "2026-05-20T15:00:00.000Z",
      receivedFromCdlAt: null,
      completedAt: null,
      needsReview: false,
      ...overrides
    },
    sync: {
      stableId: "00000000-0000-0000-0000-000000000101",
      syncVersion: 1,
      createdAt: "2026-05-20T14:00:00.000Z",
      updatedAt: "2026-05-20T14:00:00.000Z",
      deletedAt: null,
      lastSyncedAt: null,
      baseSyncVersion: 0,
      updateSource: "iphone",
      sourceDeviceId: "iphone",
      updatedByUserId: null,
      conflict: null
    }
  };
}

describe("CDL case metrics", () => {
  it("matches the iPhone open-case rule", () => {
    expect(isOpenCdlCase(makeCase({ status: "at-CDL" }))).toBe(true);
    expect(isOpenCdlCase(makeCase({ status: "rework" }))).toBe(true);
    expect(isOpenCdlCase(makeCase({ status: "completed" }))).toBe(false);
  });

  it("only counts at-CDL cases as overdue", () => {
    const now = new Date(2026, 5, 3, 12);

    expect(isOverdueAtCdl(makeCase({ status: "at-CDL", requestedReturnDate: "2026-06-01T20:00:00.000Z" }), now)).toBe(true);
    expect(isOverdueAtCdl(makeCase({ status: "intake", requestedReturnDate: "2026-06-01T20:00:00.000Z" }), now)).toBe(false);
    expect(isOverdueAtCdl(makeCase({ status: "rework", requestedReturnDate: "2026-06-01T20:00:00.000Z" }), now)).toBe(false);
  });

  it("does not count received cases as overdue", () => {
    const now = new Date(2026, 5, 3, 12);

    expect(
      isOverdueAtCdl(
        makeCase({
          requestedReturnDate: "2026-06-01T20:00:00.000Z",
          receivedFromCdlAt: "2026-06-02T14:00:00.000Z"
        }),
        now
      )
    ).toBe(false);
  });

  it("rolls weekend requested returns to the next business day", () => {
    const saturdayDue = makeCase({ requestedReturnDate: "2026-06-06T20:00:00.000Z" });

    expect(isOverdueAtCdl(saturdayDue, new Date(2026, 5, 8, 12))).toBe(false);
    expect(isOverdueAtCdl(saturdayDue, new Date(2026, 5, 9, 12))).toBe(true);
  });

  it("uses the seven-business-day sent-to-CDL fallback when no requested return exists", () => {
    const row = makeCase({ requestedReturnDate: null, sentToCdlAt: "2026-06-01T15:00:00.000Z" });

    expect(isOverdueAtCdl(row, new Date(2026, 5, 10, 12))).toBe(false);
    expect(isOverdueAtCdl(row, new Date(2026, 5, 11, 12))).toBe(true);
  });
});
