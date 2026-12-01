import { describe, expect, it } from "vitest";
import { isResolvedOverdueCase, resolveCurrentOverdueCases } from "../domain/cdlOverdueSource";
import { defaultCdlTurnaroundRuleSettings } from "../domain/cdlTurnaroundPolicy";
import type { CDLCaseSyncEnvelope, IPhoneDashboardSnapshot } from "../types";

function makeCase(
  stableId: string,
  overrides: Partial<CDLCaseSyncEnvelope["record"]> = {}
): CDLCaseSyncEnvelope {
  return {
    contractVersion: 1,
    recordType: "cdlCaseLog",
    record: {
      id: stableId,
      caseDate: "2026-06-01T14:00:00.000Z",
      direction: "Outgoing",
      status: "at-CDL",
      providerName: "Synthetic Provider",
      patientIdentifier: "SYNTHETIC, S0000",
      caseType: "Crown",
      priority: "routine",
      labName: "CDL",
      doctorCaseId: "SYN-1",
      digitalCase: false,
      deliveryMode: "digital",
      product: "Synthetic Crown",
      tooth: null,
      shade: null,
      shipDate: null,
      estimatedArrivalAtCdl: null,
      requestedReturnDate: null,
      nextWalkoverDate: null,
      sentToCdlAt: "2026-06-01T15:00:00.000Z",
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
      stableId,
      syncVersion: 1,
      createdAt: "2026-06-01T14:00:00.000Z",
      updatedAt: "2026-06-01T14:00:00.000Z",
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

function counts(overdueCases: number) {
  return {
    patients: 2,
    openTasks: 0,
    dueTodayTasks: 0,
    casesOpen: 2,
    overdueCases,
    reviewQueue: 0,
    inHouseLab: 0,
    overdueLab: 0,
    reports: overdueCases,
    equipmentDue: 0,
    equipmentDueSoon: 0,
    assetDataMissing: 0
  };
}

const baseSnapshot = {
  source: "iphone_dashboard" as const,
  capturedAt: "2026-06-17T17:00:00.000Z",
  deviceId: "iphone-test",
  updatedAt: "2026-06-17T17:01:00.000Z",
  updatedByActorId: "synthetic-operator"
};

describe("current overdue source", () => {
  it("uses v2 stable IDs as the sole row authority and reports phone-only IDs", () => {
    const webLate = makeCase("00000000-0000-0000-0000-000000000101");
    const iphoneLate = makeCase("00000000-0000-0000-0000-000000000102", {
      sentToCdlAt: "2026-06-16T15:00:00.000Z"
    });
    const missingId = "00000000-0000-0000-0000-000000000103";
    const snapshot: IPhoneDashboardSnapshot = {
      ...baseSnapshot,
      schemaVersion: 2,
      counts: counts(2),
      overdue: {
        policyVersion: "ios_cdl_turnaround_v1",
        timeZone: "America/Chicago",
        caseStableIds: [iphoneLate.sync.stableId.toUpperCase(), missingId]
      }
    };

    const result = resolveCurrentOverdueCases(
      [webLate, iphoneLate],
      snapshot,
      defaultCdlTurnaroundRuleSettings(),
      new Date("2026-06-17T12:00:00-05:00")
    );

    expect(result.mode).toBe("iphone_exact");
    expect(result.headlineCount).toBe(2);
    expect(result.rows.map((item) => item.sync.stableId)).toEqual([iphoneLate.sync.stableId]);
    expect(result.webEstimateRows.map((item) => item.sync.stableId)).toEqual([webLate.sync.stableId]);
    expect(result.missingCount).toBe(1);
    expect(result.missingCaseStableIds).toEqual([missingId]);
    expect(result.noLongerOpenCount).toBe(0);
    expect(result.unavailableCount).toBe(1);
    expect(result.countInvariantMatches).toBe(true);
  });

  it("treats a v2 empty ID list as exact rather than falling back", () => {
    const snapshot: IPhoneDashboardSnapshot = {
      ...baseSnapshot,
      schemaVersion: 2,
      counts: counts(0),
      overdue: {
        policyVersion: "ios_cdl_turnaround_v1",
        timeZone: "America/Chicago",
        caseStableIds: []
      }
    };

    const result = resolveCurrentOverdueCases(
      [makeCase("00000000-0000-0000-0000-000000000101")],
      snapshot,
      defaultCdlTurnaroundRuleSettings(),
      new Date("2026-06-17T12:00:00-05:00")
    );

    expect(result.mode).toBe("iphone_exact");
    expect(result.caseStableIds).not.toBeNull();
    expect(result.caseStableIds?.size).toBe(0);
    expect(result.availableCaseStableIds?.size).toBe(0);
    expect(result.rows).toEqual([]);
    expect(result.webEstimateRows).toHaveLength(1);
  });

  it("does not keep phone-listed rows late after they are received, completed, or deleted on the web", () => {
    const active = makeCase("00000000-0000-0000-0000-000000000101");
    const received = makeCase("00000000-0000-0000-0000-000000000102", {
      receivedFromCdlAt: "2026-06-10T15:00:00.000Z"
    });
    const completed = makeCase("00000000-0000-0000-0000-000000000103", {
      status: "completed",
      completedAt: "2026-06-10T16:00:00.000Z"
    });
    const deletedBase = makeCase("00000000-0000-0000-0000-000000000104");
    const deleted: CDLCaseSyncEnvelope = {
      ...deletedBase,
      sync: { ...deletedBase.sync, deletedAt: "2026-06-11T15:00:00.000Z" }
    };
    const snapshot: IPhoneDashboardSnapshot = {
      ...baseSnapshot,
      schemaVersion: 2,
      counts: counts(4),
      overdue: {
        policyVersion: "ios_cdl_turnaround_v1",
        timeZone: "America/Chicago",
        caseStableIds: [active, received, completed, deleted].map((item) => item.sync.stableId)
      }
    };

    const result = resolveCurrentOverdueCases(
      [active, received, completed, deleted],
      snapshot,
      defaultCdlTurnaroundRuleSettings(),
      new Date("2026-06-17T12:00:00-05:00")
    );

    expect(result.rows).toEqual([active]);
    expect(result.noLongerOpenCount).toBe(3);
    expect(result.noLongerOpenCaseStableIds).toEqual([
      received.sync.stableId,
      completed.sync.stableId,
      deleted.sync.stableId
    ]);
    expect(result.unavailableCount).toBe(3);
    expect(result.missingCount).toBe(0);
    expect(isResolvedOverdueCase(active, result)).toBe(true);
    expect(isResolvedOverdueCase(received, result)).toBe(false);
    expect(isResolvedOverdueCase(completed, result)).toBe(false);
    expect(isResolvedOverdueCase(deleted, result)).toBe(false);
  });

  it("keeps a legacy v1 phone count separate from product-aware web estimates", () => {
    const productClassifiedImplant = makeCase("00000000-0000-0000-0000-000000000101", {
      caseType: "Outgoing",
      product: "Implant Crown",
      sentToCdlAt: "2026-06-01T15:00:00.000Z"
    });
    const snapshot: IPhoneDashboardSnapshot = {
      ...baseSnapshot,
      schemaVersion: 1,
      counts: counts(9)
    };
    const settings = {
      ...defaultCdlTurnaroundRuleSettings(),
      caseTypeOverrides: { implant: 30 },
      caseTypeLabels: { implant: "Implant" }
    };

    const result = resolveCurrentOverdueCases(
      [productClassifiedImplant],
      snapshot,
      settings,
      new Date("2026-06-17T12:00:00-05:00")
    );

    expect(result.mode).toBe("iphone_count_only");
    expect(result.phoneCount).toBe(9);
    expect(result.headlineCount).toBe(9);
    expect(result.caseStableIds).toBeNull();
    expect(result.webEstimateRows).toEqual([]);
  });

  it("uses the adaptive completed-case average when no snapshot is available", () => {
    const candidate = makeCase("00000000-0000-0000-0000-000000000101");
    const longCompleted = makeCase("00000000-0000-0000-0000-000000000102", {
      status: "completed",
      sentToCdlAt: "2026-05-01T15:00:00.000Z",
      receivedFromCdlAt: "2026-05-29T15:00:00.000Z",
      completedAt: "2026-05-29T16:00:00.000Z"
    });

    const result = resolveCurrentOverdueCases(
      [candidate, longCompleted],
      null,
      defaultCdlTurnaroundRuleSettings(),
      new Date("2026-06-17T12:00:00-05:00")
    );

    expect(result.mode).toBe("web_estimate");
    expect(result.webEstimateRows).toEqual([]);
    expect(result.headlineCount).toBe(0);
  });
});
