import { describe, expect, it } from "vitest";
import {
  hasCdlQualityIssues,
  isCdlFollowUpOnHold,
  isLateCdlFollowUpEligible,
  isOpenCdlCase,
  isOverdueAtCdl,
  isQueuedWalkover,
  nextCdlFollowUpEligibleDate
} from "../domain/cdlCaseMetrics";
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
      cdlLastStatusRequestSentAt: null,
      cdlFollowUpResponseSummary: null,
      cdlPromisedReturnDate: null,
      cdlFollowUpAfterDate: null,
      cdlFollowUpRecordedAt: null,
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

  it("matches the iPhone awaiting-CDL-return rule", () => {
    const now = new Date("2026-06-17T12:00:00-05:00");

    expect(isOverdueAtCdl(makeCase({ status: "at-CDL", requestedReturnDate: "2026-06-01T20:00:00.000Z" }), now)).toBe(true);
    expect(isOverdueAtCdl(makeCase({ status: "intake", direction: "Outgoing" }), now)).toBe(true);
    expect(isOverdueAtCdl(makeCase({ status: "intake", direction: "Incoming" }), now)).toBe(false);
    expect(isOverdueAtCdl(makeCase({ status: "rework", direction: "Incoming" }), now)).toBe(false);
    expect(isOverdueAtCdl(makeCase({ status: "completed", direction: "Outgoing" }), now)).toBe(false);
  });

  it("does not count received cases as overdue", () => {
    const now = new Date("2026-06-03T12:00:00-05:00");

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

  it("keeps a future receipt in historical as-of calculations", () => {
    const item = makeCase({ receivedFromCdlAt: "2026-06-18T14:00:00.000Z" });

    expect(isOverdueAtCdl(item, new Date("2026-06-17T12:00:00-05:00"))).toBe(true);
    expect(isOverdueAtCdl(item, new Date("2026-06-18T15:00:00-05:00"))).toBe(false);
  });

  it("does not use requested return dates as the overdue rule", () => {
    const saturdayDue = makeCase({ requestedReturnDate: "2026-06-06T20:00:00.000Z", sentToCdlAt: "2026-06-01T15:00:00.000Z" });

    expect(isOverdueAtCdl(saturdayDue, new Date("2026-06-08T12:00:00-05:00"))).toBe(false);
    expect(isOverdueAtCdl(saturdayDue, new Date("2026-06-09T12:00:00-05:00"))).toBe(false);
  });

  it("uses the eleven-business-day sent-to-CDL default", () => {
    const row = makeCase({ requestedReturnDate: null, sentToCdlAt: "2026-06-01T15:00:00.000Z" });

    expect(isOverdueAtCdl(row, new Date("2026-06-16T12:00:00-05:00"))).toBe(false);
    expect(isOverdueAtCdl(row, new Date("2026-06-17T12:00:00-05:00"))).toBe(true);
  });

  it("uses case type overrides for the overdue rule", () => {
    const row = makeCase({ caseType: "Crown", requestedReturnDate: null, sentToCdlAt: "2026-06-01T15:00:00.000Z" });
    const settings = {
      defaultWorkdays: 11,
      caseTypeOverrides: { crown: 3 },
      caseTypeLabels: { crown: "Crown" }
    };

    expect(isOverdueAtCdl(row, new Date("2026-06-04T12:00:00-05:00"), settings)).toBe(false);
    expect(isOverdueAtCdl(row, new Date("2026-06-05T12:00:00-05:00"), settings)).toBe(true);
  });

  it("keeps overdue cases eligible when no CDL follow-up hold is recorded", () => {
    const now = new Date("2026-06-03T12:00:00-05:00");
    const item = makeCase({ requestedReturnDate: "2026-06-01T20:00:00.000Z", sentToCdlAt: "2026-05-14T15:00:00.000Z" });

    expect(isCdlFollowUpOnHold(item, now)).toBe(false);
    expect(isLateCdlFollowUpEligible(item, now)).toBe(true);
  });

  it("suppresses late follow-up until an explicit recheck date arrives", () => {
    const item = makeCase({
      requestedReturnDate: "2026-06-01T20:00:00.000Z",
      sentToCdlAt: "2026-05-14T15:00:00.000Z",
      cdlFollowUpResponseSummary: "CDL is waiting on a remake.",
      cdlFollowUpAfterDate: "2026-06-05T14:00:00.000Z",
      cdlFollowUpRecordedAt: "2026-06-03T14:00:00.000Z"
    });

    expect(nextCdlFollowUpEligibleDate(item)?.toISOString()).toBe(new Date("2026-06-05T00:00:00-05:00").toISOString());
    expect(isCdlFollowUpOnHold(item, new Date("2026-06-04T12:00:00-05:00"))).toBe(true);
    expect(isLateCdlFollowUpEligible(item, new Date("2026-06-04T12:00:00-05:00"))).toBe(false);
    expect(isCdlFollowUpOnHold(item, new Date("2026-06-05T09:00:00-05:00"))).toBe(false);
    expect(isLateCdlFollowUpEligible(item, new Date("2026-06-05T09:00:00-05:00"))).toBe(true);
  });

  it("holds promised returns through the promise and reopens the next business day", () => {
    const item = makeCase({
      requestedReturnDate: "2026-06-01T20:00:00.000Z",
      sentToCdlAt: "2026-05-14T15:00:00.000Z",
      cdlFollowUpResponseSummary: "CDL promised Friday return.",
      cdlPromisedReturnDate: "2026-06-05T20:00:00.000Z",
      cdlFollowUpRecordedAt: "2026-06-03T14:00:00.000Z"
    });

    expect(nextCdlFollowUpEligibleDate(item)?.toISOString()).toBe(new Date("2026-06-08T00:00:00-05:00").toISOString());
    expect(isCdlFollowUpOnHold(item, new Date("2026-06-07T12:00:00-05:00"))).toBe(true);
    expect(isLateCdlFollowUpEligible(item, new Date("2026-06-07T12:00:00-05:00"))).toBe(false);
    expect(isCdlFollowUpOnHold(item, new Date("2026-06-08T09:00:00-05:00"))).toBe(false);
    expect(isLateCdlFollowUpEligible(item, new Date("2026-06-08T09:00:00-05:00"))).toBe(true);
  });

  it("moves weekend recheck dates to the next business day", () => {
    const item = makeCase({
      requestedReturnDate: "2026-06-01T20:00:00.000Z",
      cdlFollowUpAfterDate: "2026-06-06T14:00:00.000Z"
    });

    expect(nextCdlFollowUpEligibleDate(item)?.toISOString()).toBe(new Date("2026-06-08T00:00:00-05:00").toISOString());
    expect(isCdlFollowUpOnHold(item, new Date("2026-06-07T12:00:00-05:00"))).toBe(true);
    expect(isCdlFollowUpOnHold(item, new Date("2026-06-08T09:00:00-05:00"))).toBe(false);
  });

  it("matches the iPhone explicit review flag", () => {
    expect(hasCdlQualityIssues(makeCase({ needsReview: true }))).toBe(true);
  });

  it("matches iPhone quality checks for required synced fields", () => {
    const complete = makeCase({
      providerName: "Synthetic Provider",
      patientIdentifier: "SYNTHETIC, S0000",
      doctorCaseId: "CN-1",
      product: "Crown",
      caseType: "Crown",
      requestedReturnDate: "2026-06-05T20:00:00.000Z",
      sentToCdlAt: "2026-06-01T15:00:00.000Z"
    });

    expect(hasCdlQualityIssues(complete)).toBe(false);
    expect(hasCdlQualityIssues(makeCase({ ...complete.record, patientIdentifier: "" }))).toBe(true);
    expect(hasCdlQualityIssues(makeCase({ ...complete.record, patientIdentifier: "LAST, UNKNOWN" }))).toBe(true);
    expect(hasCdlQualityIssues(makeCase({ ...complete.record, providerName: "DR" }))).toBe(true);
    expect(hasCdlQualityIssues(makeCase({ ...complete.record, doctorCaseId: null }))).toBe(true);
    expect(hasCdlQualityIssues(makeCase({ ...complete.record, product: null, caseType: "" }))).toBe(true);
    expect(hasCdlQualityIssues(makeCase({ ...complete.record, requestedReturnDate: null }))).toBe(true);
  });

  it("matches iPhone quality checks for date ordering", () => {
    expect(
      hasCdlQualityIssues(
        makeCase({
          doctorCaseId: "CN-1",
          requestedReturnDate: "2026-05-31T20:00:00.000Z",
          sentToCdlAt: "2026-06-01T15:00:00.000Z"
        })
      )
    ).toBe(true);
    expect(
      hasCdlQualityIssues(
        makeCase({
          doctorCaseId: "CN-1",
          requestedReturnDate: "2026-06-05T20:00:00.000Z",
          sentToCdlAt: "2026-06-01T15:00:00.000Z",
          receivedFromCdlAt: "2026-05-31T15:00:00.000Z"
        })
      )
    ).toBe(true);
  });

  it("compares requested return and sent-to-CDL by clinic day", () => {
    const base = {
      providerName: "Synthetic Provider",
      patientIdentifier: "SYNTHETIC, S0000",
      doctorCaseId: "CN-1",
      product: "Crown",
      caseType: "Crown"
    };
    // Due December 3 (clinic noon), sent December 3 at 2 p.m. Chicago: same clinic day, not a quality issue.
    expect(
      hasCdlQualityIssues(
        makeCase({ ...base, requestedReturnDate: "2026-12-03T18:00:00.000Z", sentToCdlAt: "2026-12-03T20:00:00.000Z" })
      )
    ).toBe(false);
    // Sent December 3 at 11:30 p.m. Chicago (already December 4 in UTC): still the same clinic day.
    expect(
      hasCdlQualityIssues(
        makeCase({ ...base, requestedReturnDate: "2026-12-03T18:00:00.000Z", sentToCdlAt: "2026-12-04T05:30:00.000Z" })
      )
    ).toBe(false);
    // Due December 2, sent December 3: a genuinely earlier due day.
    expect(
      hasCdlQualityIssues(
        makeCase({ ...base, requestedReturnDate: "2026-12-02T18:00:00.000Z", sentToCdlAt: "2026-12-03T15:00:00.000Z" })
      )
    ).toBe(true);
    // Received before sent stays a chronological check.
    expect(
      hasCdlQualityIssues(
        makeCase({
          ...base,
          requestedReturnDate: "2026-12-10T18:00:00.000Z",
          sentToCdlAt: "2026-12-03T20:00:00.000Z",
          receivedFromCdlAt: "2026-12-03T19:59:00.000Z"
        })
      )
    ).toBe(true);
  });

  it("does not require sent-to-CDL for queued walkover cases", () => {
    expect(
      hasCdlQualityIssues(
        makeCase({
          doctorCaseId: "CN-1",
          requestedReturnDate: "2026-06-05T20:00:00.000Z",
          sentToCdlAt: null,
          deliveryMode: "walk over",
          nextWalkoverDate: "2026-06-02T15:00:00.000Z"
        })
      )
    ).toBe(false);
  });
});

describe("isQueuedWalkover predicate", () => {
  it("returns true for a case that is walkover-delivery-mode, has nextWalkoverDate, and has not been sent", () => {
    const item = makeCase({
      deliveryMode: "walk-over",
      nextWalkoverDate: "2026-06-02T09:00:00.000Z",
      sentToCdlAt: null,
      receivedFromCdlAt: null
    });
    expect(isQueuedWalkover(item)).toBe(true);
  });

  it("accepts all recognised walkover delivery-mode spellings", () => {
    const base = {
      nextWalkoverDate: "2026-06-02T09:00:00.000Z",
      sentToCdlAt: null,
      receivedFromCdlAt: null
    };
    for (const mode of ["walk-over", "walkover", "walk over", "hand-carry", "hand carry"]) {
      expect(isQueuedWalkover(makeCase({ ...base, deliveryMode: mode }))).toBe(true);
    }
  });

  it("returns false when sentToCdlAt is already set", () => {
    expect(
      isQueuedWalkover(
        makeCase({
          deliveryMode: "walk-over",
          nextWalkoverDate: "2026-06-02T09:00:00.000Z",
          sentToCdlAt: "2026-06-02T10:00:00.000Z",
          receivedFromCdlAt: null
        })
      )
    ).toBe(false);
  });

  it("returns false when nextWalkoverDate is null", () => {
    expect(
      isQueuedWalkover(
        makeCase({
          deliveryMode: "walk-over",
          nextWalkoverDate: null,
          sentToCdlAt: null,
          receivedFromCdlAt: null
        })
      )
    ).toBe(false);
  });

  it("returns false for non-walkover delivery modes", () => {
    expect(
      isQueuedWalkover(
        makeCase({
          deliveryMode: "courier",
          nextWalkoverDate: "2026-06-02T09:00:00.000Z",
          sentToCdlAt: null,
          receivedFromCdlAt: null
        })
      )
    ).toBe(false);
  });

  it("returns false when receivedFromCdlAt is set", () => {
    expect(
      isQueuedWalkover(
        makeCase({
          deliveryMode: "walk-over",
          nextWalkoverDate: "2026-06-02T09:00:00.000Z",
          sentToCdlAt: null,
          receivedFromCdlAt: "2026-06-03T11:00:00.000Z"
        })
      )
    ).toBe(false);
  });
});
