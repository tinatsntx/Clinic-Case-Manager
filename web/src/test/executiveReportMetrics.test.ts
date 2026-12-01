import { describe, expect, it } from "vitest";
import { buildExecutiveReport } from "../domain/executiveReportMetrics";
import { defaultCdlTurnaroundRuleSettings } from "../domain/cdlTurnaroundPolicy";
import type { CDLCaseSyncEnvelope, IPhoneDashboardSnapshot } from "../types";

function makeCase(id: string, overrides: Partial<CDLCaseSyncEnvelope["record"]> = {}): CDLCaseSyncEnvelope {
  return {
    contractVersion: 1,
    recordType: "cdlCaseLog",
    record: {
      id,
      caseDate: "2026-05-20T14:00:00.000Z",
      direction: "Outgoing",
      status: "at-CDL",
      providerName: "Synthetic Provider",
      patientIdentifier: "SYNTHETIC, S0000",
      caseType: "Crown",
      priority: "routine",
      labName: "CDL",
      doctorCaseId: "SYN-CASE",
      digitalCase: false,
      deliveryMode: "walk-over",
      product: "Synthetic Crown",
      tooth: null,
      shade: null,
      shipDate: null,
      estimatedArrivalAtCdl: null,
      requestedReturnDate: "2026-05-30T20:00:00.000Z",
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
      stableId: id,
      syncVersion: 1,
      createdAt: "2026-05-20T14:05:00.000Z",
      updatedAt: "2026-05-25T12:00:00.000Z",
      deletedAt: null,
      lastSyncedAt: null,
      baseSyncVersion: 0,
      updateSource: "seed",
      sourceDeviceId: "synthetic-seed",
      updatedByUserId: "synthetic-seed",
      conflict: null
    }
  };
}

const snapshot: IPhoneDashboardSnapshot = {
  source: "iphone_dashboard",
  schemaVersion: 1,
  capturedAt: "2026-05-25T20:30:00.000Z",
  deviceId: "synthetic-device",
  counts: {
    patients: 453,
    openTasks: 0,
    dueTodayTasks: 0,
    casesOpen: 67,
    overdueCases: 9,
    reviewQueue: 0,
    inHouseLab: 4,
    overdueLab: 1,
    reports: 9,
    equipmentDue: 0,
    equipmentDueSoon: 0,
    assetDataMissing: 7
  },
  updatedAt: "2026-05-25T20:31:00.000Z",
  updatedByActorId: "synthetic-operator"
};

describe("executive report metrics", () => {
  it("builds period CDL metrics and labels lab counts as snapshot-only", () => {
    const report = buildExecutiveReport(
      [
        makeCase("00000000-0000-0000-0000-000000000101", { needsReview: true }),
        makeCase("00000000-0000-0000-0000-000000000102", {
          caseDate: "2026-05-21T14:00:00.000Z",
          status: "completed",
          direction: "Incoming",
          caseType: "Bridge",
          digitalCase: true,
          requestedReturnDate: "2026-05-29T20:00:00.000Z",
          sentToCdlAt: "2026-05-21T15:00:00.000Z",
          receivedFromCdlAt: "2026-05-22T15:00:00.000Z",
          completedAt: "2026-05-22T16:00:00.000Z"
        })
      ],
      snapshot,
      defaultCdlTurnaroundRuleSettings(),
      { period: "month", asOfDate: "2026-05-25" }
    );

    expect(report.periodLabel).toContain("Month ending");
    expect(report.metrics.find((metric) => metric.label === "Created")?.value).toBe("2");
    expect(report.metrics.find((metric) => metric.label === "Completed")?.value).toBe("1");
    expect(report.metrics.find((metric) => metric.label === "Completion Rate")?.value).toBe("50%");
    expect(report.metrics.find((metric) => metric.label === "On-Time Returns")?.value).toBe("100%");
    expect(report.metrics.find((metric) => metric.label === "Avg Turnaround")?.value).toBe("1.0 workdays");
    expect(report.metrics.find((metric) => metric.label === "Digital Mix")?.value).toBe("50%");
    expect(report.metrics.find((metric) => metric.label === "In-House Lab")).toMatchObject({
      value: "4",
      source: "iphone_snapshot"
    });
    expect(Object.keys(report).some((key) => key.startsWith("caseProof"))).toBe(false);
    expect(report.textBody).not.toContain("CaseProof");

    expect(report.labSummary[1]).toMatchObject({
      label: "Overdue Lab Work",
      value: "1",
      note: "Snapshot count; no row-level web history yet"
    });
    expect(report.actions.join(" ")).toContain("quality-review");
    expect(report.textBody).toContain("Lab metrics: latest iPhone dashboard snapshot");
    expect(report.textBody).toContain("Provider Workload");
  });

  it("counts late-evening returns on the due clinic day and early next-day returns as late", () => {
    const completed = { status: "completed", requestedReturnDate: "2026-12-03T18:00:00Z" } as const;
    const cases = [
      makeCase("synthetic-on-time", { ...completed, receivedFromCdlAt: "2026-12-04T05:30:00Z" }),
      makeCase("synthetic-late", { ...completed, receivedFromCdlAt: "2026-12-04T09:00:00Z" })
    ];
    const settings = defaultCdlTurnaroundRuleSettings();
    const report = buildExecutiveReport(cases, null, settings, { period: "month", asOfDate: "2026-12-04" });

    expect(report.metrics.find((metric) => metric.label === "On-Time Returns")).toMatchObject({
      value: "50%",
      note: "1 on time, 1 late"
    });
    const dueDayReport = buildExecutiveReport(cases, null, settings, { period: "month", asOfDate: "2026-12-04T05:45:00Z" });

    expect(dueDayReport.metrics.find((metric) => metric.label === "On-Time Returns")).toMatchObject({
      value: "100%",
      note: "1 on time, 0 late"
    });
    expect(dueDayReport.metrics.find((metric) => metric.label === "Completed")?.value).toBe("1");
  });
});
