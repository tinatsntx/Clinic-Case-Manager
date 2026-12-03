import { describe, expect, it } from "vitest";
import { isOverdueAtCdl } from "../domain/cdlCaseMetrics";
import { isResolvedOverdueCase, resolveCurrentOverdueCases } from "../domain/cdlOverdueSource";
import {
  buildTurnaroundEvaluationContext,
  defaultCdlTurnaroundRuleSettings,
  effectiveTurnaroundWorkdaysForCase,
  effectiveTurnaroundWorkdaysWithContext
} from "../domain/cdlTurnaroundPolicy";
import type { CDLCaseSyncEnvelope } from "../types";
import { formatDisplayDate } from "../utils/dateFormat";

function syntheticCase(id: string, overrides: Partial<CDLCaseSyncEnvelope["record"]> = {}): CDLCaseSyncEnvelope {
  const now = "2026-11-20T12:00:00.000Z";
  return {
    contractVersion: 1,
    recordType: "cdlCaseLog",
    record: {
      id,
      caseDate: "2026-10-15T12:00:00.000Z",
      direction: "Outgoing",
      status: "at-CDL",
      providerName: "Dr. Sample Alpha",
      patientIdentifier: "SYNTHETIC, S1234",
      caseType: "Crown",
      priority: "routine",
      labName: "CDL",
      doctorCaseId: "CN20001",
      digitalCase: true,
      deliveryMode: "shipping",
      product: "Zirconia Crown",
      tooth: "14",
      shade: "A2",
      shipDate: null,
      estimatedArrivalAtCdl: null,
      requestedReturnDate: "2026-11-10",
      nextWalkoverDate: null,
      sentToCdlAt: "2026-10-20T12:00:00.000Z",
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
      stableId: id,
      syncVersion: 1,
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
      lastSyncedAt: now,
      baseSyncVersion: 0,
      updateSource: "web",
      sourceDeviceId: null,
      updatedByUserId: "tester",
      conflict: null
    }
  };
}

describe("Web performance optimizations", () => {
  it("matches precomputed turnaround context with direct per-case calculation and O(1) overdue lookup", () => {
    const settings = defaultCdlTurnaroundRuleSettings();
    const completedCrown = syntheticCase("11111111-1111-4111-8111-111111111111", {
      status: "completed",
      sentToCdlAt: "2026-10-01T12:00:00.000Z",
      receivedFromCdlAt: "2026-10-26T12:00:00.000Z",
      completedAt: "2026-10-26T12:00:00.000Z"
    });
    const overdueCrown = syntheticCase("22222222-2222-4222-8222-222222222222", {
      status: "at-CDL",
      sentToCdlAt: "2026-10-01T12:00:00.000Z"
    });
    const recentCrown = syntheticCase("33333333-3333-4333-8333-333333333333", {
      status: "at-CDL",
      sentToCdlAt: "2026-11-18T12:00:00.000Z"
    });
    const cases = [completedCrown, overdueCrown, recentCrown];
    const now = new Date("2026-11-20T18:00:00.000Z");

    const context = buildTurnaroundEvaluationContext(cases, settings);
    for (const item of cases) {
      expect(effectiveTurnaroundWorkdaysWithContext(item.record, context)).toBe(
        effectiveTurnaroundWorkdaysForCase(item.record, settings, cases).effectiveWorkdays
      );
      expect(isOverdueAtCdl(item, now, settings, cases, context)).toBe(
        isOverdueAtCdl(item, now, settings, cases)
      );
    }

    const resolution = resolveCurrentOverdueCases(cases, null, settings, now);
    expect(resolution.webEstimateRowIds?.has(overdueCrown.sync.stableId)).toBe(true);
    expect(isResolvedOverdueCase(overdueCrown, resolution)).toBe(true);
    expect(isResolvedOverdueCase(recentCrown, resolution)).toBe(false);
  });

  it("caches Intl.DateTimeFormat instances consistently in formatDisplayDate", () => {
    const opts = {
      locale: "en-US",
      dateOnly: { month: "short", day: "numeric" } as const,
      dateTime: { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" } as const
    };
    const first = formatDisplayDate("2026-11-15", opts);
    const second = formatDisplayDate("2026-11-15", opts);
    expect(first).toBe("Nov 15");
    expect(second).toBe(first);
    expect(formatDisplayDate("2026-11-15T18:30:00.000Z", opts)).toContain("Nov 15");
  });
});
