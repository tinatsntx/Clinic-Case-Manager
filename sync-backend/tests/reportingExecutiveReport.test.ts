import { describe, expect, it } from "vitest";
import {
  buildExecutiveReport,
  hasCdlQualityIssues,
  periodRange,
  toDateLabel
} from "../src/reporting/executiveReport";
import type { CDLCaseSyncEnvelope, IPhoneDashboardSnapshot } from "../src/types";

let caseCounter = 0;

function makeCase(overrides: Partial<CDLCaseSyncEnvelope["record"]> = {}): CDLCaseSyncEnvelope {
  caseCounter += 1;
  const id = `00000000-0000-0000-0000-${String(caseCounter).padStart(12, "0")}`;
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

describe("backend executive report - period ranges", () => {
  it("computes Monday-start weeks, calendar months, quarters, and years", () => {
    expect(periodRange("week", "2026-06-09")).toEqual({ startKey: "2026-06-08", endKey: "2026-06-09" });
    expect(periodRange("week", "2026-06-07")).toEqual({ startKey: "2026-06-01", endKey: "2026-06-07" });
    expect(periodRange("month", "2026-05-25")).toEqual({ startKey: "2026-05-01", endKey: "2026-05-25" });
    expect(periodRange("quarter", "2026-05-25")).toEqual({ startKey: "2026-04-01", endKey: "2026-05-25" });
    expect(periodRange("year", "2026-05-25")).toEqual({ startKey: "2026-01-01", endKey: "2026-05-25" });
  });

  it("labels day keys deterministically", () => {
    expect(toDateLabel("2026-05-25")).toBe("May 25, 2026");
    expect(toDateLabel("2026-12-01")).toBe("Dec 1, 2026");
  });
});

describe("backend executive report - quality checks", () => {
  const complete = (): CDLCaseSyncEnvelope => makeCase();

  it("matches the web quality rules for required fields", () => {
    expect(hasCdlQualityIssues(complete())).toBe(false);
    expect(hasCdlQualityIssues(makeCase({ needsReview: true }))).toBe(true);
    expect(hasCdlQualityIssues(makeCase({ patientIdentifier: "" }))).toBe(true);
    expect(hasCdlQualityIssues(makeCase({ patientIdentifier: "LAST, UNKNOWN" }))).toBe(true);
    expect(hasCdlQualityIssues(makeCase({ providerName: "DR" }))).toBe(true);
    expect(hasCdlQualityIssues(makeCase({ doctorCaseId: null }))).toBe(true);
    expect(hasCdlQualityIssues(makeCase({ product: null, caseType: "" }))).toBe(true);
    expect(hasCdlQualityIssues(makeCase({ requestedReturnDate: null }))).toBe(true);
  });

  it("matches the web quality rules for direction and date ordering", () => {
    expect(hasCdlQualityIssues(makeCase({ sentToCdlAt: null }))).toBe(true);
    expect(
      hasCdlQualityIssues(makeCase({ sentToCdlAt: null, deliveryMode: "walk over", nextWalkoverDate: "2026-05-22" }))
    ).toBe(false);
    expect(
      hasCdlQualityIssues(makeCase({ direction: "Incoming", receivedFromCdlAt: null }))
    ).toBe(true);
    expect(
      hasCdlQualityIssues(makeCase({ requestedReturnDate: "2026-05-19", sentToCdlAt: "2026-05-20T15:00:00.000Z" }))
    ).toBe(true);
    expect(
      hasCdlQualityIssues(
        makeCase({ receivedFromCdlAt: "2026-05-19T15:00:00.000Z", sentToCdlAt: "2026-05-20T15:00:00.000Z" })
      )
    ).toBe(true);
  });
});

describe("backend executive report - metrics", () => {
  it("matches the web engine anchor scenario", () => {
    const report = buildExecutiveReport(
      [
        makeCase({ needsReview: true }),
        makeCase({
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
      undefined,
      { period: "month", asOfDate: "2026-05-25" }
    );

    expect(report.periodLabel).toBe("Month ending May 25, 2026");
    expect(report.periodStartDayKey).toBe("2026-05-01");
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
    expect(report.labSummary[1]).toMatchObject({
      label: "Overdue Lab Work",
      value: "1",
      note: "Snapshot count; no row-level web history yet"
    });
    expect(report.actions.join(" ")).toContain("quality-review");
    expect(report.textBody).toContain("Lab metrics: latest iPhone dashboard snapshot");
    expect(report.textBody).toContain("Provider Workload");
  });

  it("counts overdue open rows against the clinic-local 11-workday rule", () => {
    // Sent Fri 2026-05-01; by Mon 2026-05-25 (Memorial Day excluded) 15
    // workdays have elapsed, so the row is past the 11-workday default.
    const overdue = makeCase({
      caseDate: "2026-05-01T14:00:00.000Z",
      sentToCdlAt: "2026-05-01T15:00:00.000Z",
      requestedReturnDate: "2026-05-15T20:00:00.000Z"
    });
    const report = buildExecutiveReport([overdue], null, undefined, { period: "month", asOfDate: "2026-05-25" });

    expect(report.metrics.find((metric) => metric.label === "Overdue Work")?.value).toBe("1");
    expect(report.metrics.find((metric) => metric.label === "Open Backlog")?.value).toBe("1");
    expect(report.providerWorkload[0]).toMatchObject({ providerName: "Synthetic Provider", open: 1, overdue: 1 });
    expect(report.actions.join(" ")).toContain("overdue CDL case");
  });

  it("labels lab metrics as missing without an iPhone snapshot", () => {
    const report = buildExecutiveReport([makeCase()], null, undefined, { period: "week", asOfDate: "2026-05-25" });

    expect(report.metrics.find((metric) => metric.label === "In-House Lab")).toMatchObject({
      value: "--",
      note: "No iPhone snapshot"
    });
    expect(report.labSummary[0].value).toBe("--");
    expect(report.textBody).toContain("no iPhone dashboard snapshot available");
    expect(report.actions.join(" ")).not.toContain("in-house lab counts");
  });

  it("excludes deleted rows and out-of-period rows from period metrics", () => {
    const inPeriod = makeCase();
    const deleted = makeCase();
    deleted.sync = { ...deleted.sync, deletedAt: "2026-05-22T00:00:00.000Z" };
    const beforePeriod = makeCase({ caseDate: "2026-04-30T14:00:00.000Z" });

    const report = buildExecutiveReport([inPeriod, deleted, beforePeriod], null, undefined, {
      period: "month",
      asOfDate: "2026-05-25"
    });

    expect(report.metrics.find((metric) => metric.label === "Created")?.value).toBe("1");
    // The April case is still open on or before the period end, so backlog counts it.
    expect(report.metrics.find((metric) => metric.label === "Open Backlog")?.value).toBe("2");
    expect(report.textBody).toContain("synced CDL rows (2 active rows)");
  });

  it("honors an explicit timezone for period membership", () => {
    // 2026-06-01T01:00Z is still 2026-05-31 in Chicago, but June 1 in UTC.
    const boundary = makeCase({ caseDate: "2026-06-01T01:00:00.000Z" });

    const chicago = buildExecutiveReport([boundary], null, undefined, { period: "month", asOfDate: "2026-06-09" });
    expect(chicago.metrics.find((metric) => metric.label === "Created")?.value).toBe("0");

    const utc = buildExecutiveReport([boundary], null, undefined, {
      period: "month",
      asOfDate: "2026-06-09",
      timeZone: "UTC"
    });
    expect(utc.metrics.find((metric) => metric.label === "Created")?.value).toBe("1");
  });
});
