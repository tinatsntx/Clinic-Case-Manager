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
    expect(report.caseProofStatus.summaryLabel).toBe("CaseProof platform status");
    expect(report.caseProofStatus.summaryValue).toBe("Synthetic / read-only");
    expect(report.caseProofStatus.summaryNote).toContain("draft gates visible");
    expect(report.caseProofStatus.rows.map((row) => row.label)).toEqual([
      "Packet readiness preview",
      "Account isolation",
      "Lab directory posture",
      "External exchange"
    ]);
    expect(report.caseProofStatus.rows.find((row) => row.label === "External exchange")).toMatchObject({
      value: "3/3",
      statusLabel: "No draft calls"
    });
    expect(report.caseProofStatus.safetyNote).toContain("no CaseProof backend calls");
    expect(report.textBody).not.toContain("CaseProof platform status");
    expect(report.caseProofPracticeScorecard.summaryLabel).toBe("Practice submission-quality scorecard");
    expect(report.caseProofPracticeScorecard.summaryValue).toBe("Synthetic monthly preview");
    expect(report.caseProofPracticeScorecard.summaryNote).toContain("7 of 8 requirements clear");
    expect(report.caseProofPracticeScorecard.rows.map((row) => row.label)).toEqual([
      "Completeness preview",
      "Top missing item",
      "Human review decisions",
      "Remake/rework inputs"
    ]);
    expect(report.caseProofPracticeScorecard.rows.find((row) => row.label === "Top missing item")).toMatchObject({
      value: "Shade",
      statusLabel: "Needs review"
    });
    expect(report.caseProofPracticeScorecard.rows.find((row) => row.label === "Human review decisions")).toMatchObject({
      value: "6 confirmed",
      statusLabel: "1 held"
    });
    expect(report.caseProofPracticeScorecard.safetyNote).toContain("stays out of copy/download output");
    expect(report.textBody).not.toContain("Practice submission-quality scorecard");
    expect(report.caseProofMissingItemTrend.summaryLabel).toBe("Synthetic missing-item trend");
    expect(report.caseProofMissingItemTrend.summaryValue).toBe("3-month preview");
    expect(report.caseProofMissingItemTrend.summaryNote).toContain("1 current missing item");
    expect(report.caseProofMissingItemTrend.rows.map((row) => row.label)).toEqual([
      "Current synthetic month",
      "Prior synthetic month",
      "Baseline synthetic month"
    ]);
    expect(report.caseProofMissingItemTrend.rows.find((row) => row.label === "Current synthetic month")).toMatchObject({
      value: "1 missing",
      statusLabel: "Shade"
    });
    expect(report.caseProofMissingItemTrend.safetyNote).toContain("stays out of copy/download output");
    expect(report.textBody).not.toContain("Synthetic missing-item trend");
    expect(report.caseProofLabOwnerReadinessScorecard.summaryLabel).toBe("Synthetic lab-owner readiness scorecard");
    expect(report.caseProofLabOwnerReadinessScorecard.summaryValue).toBe("Preview only");
    expect(report.caseProofLabOwnerReadinessScorecard.summaryNote).toContain("1 lab-side blocker visible");
    expect(report.caseProofLabOwnerReadinessScorecard.rows.map((row) => row.label)).toEqual([
      "Packet handoff readiness",
      "Lab-side blocker view",
      "Draft exchange posture",
      "Ownership boundary"
    ]);
    expect(
      report.caseProofLabOwnerReadinessScorecard.rows.find((row) => row.label === "Lab-side blocker view")
    ).toMatchObject({
      value: "1 blocker",
      statusLabel: "Shade"
    });
    expect(
      report.caseProofLabOwnerReadinessScorecard.rows.find((row) => row.label === "Draft exchange posture")
    ).toMatchObject({
      value: "3/3",
      statusLabel: "No draft calls"
    });
    expect(report.caseProofLabOwnerReadinessScorecard.safetyNote).toContain("live lab exchange");
    expect(report.textBody).not.toContain("Synthetic lab-owner readiness scorecard");
    expect(report.caseProofRemakeReworkReadiness.summaryLabel).toBe("Synthetic remake/rework readiness");
    expect(report.caseProofRemakeReworkReadiness.summaryValue).toBe("Preview only");
    expect(report.caseProofRemakeReworkReadiness.summaryNote).toContain("1 active hold");
    expect(report.caseProofRemakeReworkReadiness.rows.map((row) => row.label)).toEqual([
      "Hold-impact preview",
      "Root-cause input readiness",
      "Waiver signal",
      "Reporting boundary"
    ]);
    expect(report.caseProofRemakeReworkReadiness.rows.find((row) => row.label === "Hold-impact preview")).toMatchObject({
      value: "1 active hold",
      statusLabel: "Shade"
    });
    expect(report.caseProofRemakeReworkReadiness.rows.find((row) => row.label === "Reporting boundary")).toMatchObject({
      value: "No event write",
      statusLabel: "Report-only"
    });
    expect(report.caseProofRemakeReworkReadiness.safetyNote).toContain("remake event creation");
    expect(report.textBody).not.toContain("Synthetic remake/rework readiness");
    expect(report.caseProofOfficeReadiness.summaryLabel).toBe("Synthetic office readiness");
    expect(report.caseProofOfficeReadiness.summaryValue).toBe("Preview only");
    expect(report.caseProofOfficeReadiness.summaryNote).toContain("workflow steps ready");
    expect(report.caseProofOfficeReadiness.rows.map((row) => row.label)).toEqual([
      "Workflow readiness",
      "Setup attention",
      "Review coverage",
      "Safeguard posture"
    ]);
    expect(report.caseProofOfficeReadiness.rows.find((row) => row.label === "Setup attention")).toMatchObject({
      value: "2 items",
      statusLabel: "Shade"
    });
    expect(report.caseProofOfficeReadiness.rows.find((row) => row.label === "Safeguard posture")).toMatchObject({
      value: "3/3",
      statusLabel: "No draft calls"
    });
    expect(report.caseProofOfficeReadiness.safetyNote).toContain("operational routing");
    expect(report.textBody).not.toContain("Synthetic office readiness");
    expect(report.caseProofNextSetupActions.summaryLabel).toBe("Synthetic next setup actions");
    expect(report.caseProofNextSetupActions.summaryValue).toBe("Preview only");
    expect(report.caseProofNextSetupActions.summaryNote).toContain("setup items need review");
    expect(report.caseProofNextSetupActions.rows.map((row) => row.label)).toEqual([
      "Next setup action",
      "Packet action posture",
      "Exchange action posture",
      "Account action posture"
    ]);
    expect(report.caseProofNextSetupActions.rows.find((row) => row.label === "Next setup action")).toMatchObject({
      value: "Shade",
      statusLabel: "Needs review"
    });
    expect(report.caseProofNextSetupActions.rows.find((row) => row.label === "Packet action posture")).toMatchObject({
      value: "Blocked until review",
      statusLabel: "Staff review required"
    });
    expect(report.caseProofNextSetupActions.rows.find((row) => row.label === "Exchange action posture")).toMatchObject({
      value: "No draft calls",
      statusLabel: "3/3 closed"
    });
    expect(report.caseProofNextSetupActions.safetyNote).toContain("follow-up");
    expect(report.textBody).not.toContain("Synthetic next setup actions");
    expect(report.caseProofHandoffBoundary.summaryLabel).toBe("Synthetic handoff boundary");
    expect(report.caseProofHandoffBoundary.summaryValue).toBe("Preview only");
    expect(report.caseProofHandoffBoundary.summaryNote).toContain("1 clear boundary");
    expect(report.caseProofHandoffBoundary.rows.map((row) => row.label)).toEqual([
      "Packet snapshot",
      "Review note",
      "Delivery channel",
      "Operational handoff"
    ]);
    expect(report.caseProofHandoffBoundary.rows.find((row) => row.label === "Review note")).toMatchObject({
      value: "Needs review",
      statusLabel: "Review boundary"
    });
    expect(report.caseProofHandoffBoundary.rows.find((row) => row.label === "Delivery channel")).toMatchObject({
      value: "Blocked",
      statusLabel: "Parked boundary"
    });
    expect(report.caseProofHandoffBoundary.safetyNote).toContain("public links");
    expect(report.textBody).not.toContain("Synthetic handoff boundary");
    expect(report.caseProofHandoffGuardrails.summaryLabel).toBe("Synthetic handoff guardrails");
    expect(report.caseProofHandoffGuardrails.summaryValue).toBe("Preview only");
    expect(report.caseProofHandoffGuardrails.summaryNote).toContain("2 guardrails clear");
    expect(report.caseProofHandoffGuardrails.summaryNote).toContain("4 blocked guardrails");
    expect(report.caseProofHandoffGuardrails.rows.map((row) => row.label)).toEqual([
      "Synthetic/demo-safe only",
      "Read-only",
      "Route creation",
      "Write path",
      "External transfer",
      "Runtime expansion"
    ]);
    expect(report.caseProofHandoffGuardrails.rows.find((row) => row.label === "Read-only")).toMatchObject({
      value: "Clear",
      statusLabel: "Clear guardrail"
    });
    expect(report.caseProofHandoffGuardrails.rows.find((row) => row.label === "External transfer")).toMatchObject({
      value: "Blocked",
      statusLabel: "Parked guardrail"
    });
    expect(report.caseProofHandoffGuardrails.safetyNote).toContain("external transfer");
    expect(report.textBody).not.toContain("Synthetic handoff guardrails");
    expect(report.caseProofHandoffBlockers.summaryLabel).toBe("Synthetic handoff blockers");
    expect(report.caseProofHandoffBlockers.summaryValue).toBe("Preview only");
    expect(report.caseProofHandoffBlockers.summaryNote).toContain("1 blocker clear");
    expect(report.caseProofHandoffBlockers.summaryNote).toContain("1 need review");
    expect(report.caseProofHandoffBlockers.summaryNote).toContain("3 parked blockers");
    expect(report.caseProofHandoffBlockers.rows.map((row) => row.label)).toEqual([
      "Packet visible",
      "Staff note open",
      "Delivery disabled",
      "Exchange disabled",
      "Production locked"
    ]);
    expect(report.caseProofHandoffBlockers.rows.find((row) => row.label === "Staff note open")).toMatchObject({
      value: "Needs review",
      statusLabel: "Review blocker"
    });
    expect(report.caseProofHandoffBlockers.rows.find((row) => row.label === "Exchange disabled")).toMatchObject({
      value: "Blocked",
      statusLabel: "Parked blocker"
    });
    expect(report.caseProofHandoffBlockers.safetyNote).toContain("delivery action");
    expect(report.caseProofHandoffBlockers.safetyNote).toContain("external transfer");
    expect(report.textBody).not.toContain("Synthetic handoff blockers");
    expect(report.caseProofHandoffDependencies.summaryLabel).toBe("Synthetic handoff dependencies");
    expect(report.caseProofHandoffDependencies.summaryValue).toBe("Preview only");
    expect(report.caseProofHandoffDependencies.summaryNote).toContain("1 dependency clear");
    expect(report.caseProofHandoffDependencies.summaryNote).toContain("1 need review");
    expect(report.caseProofHandoffDependencies.summaryNote).toContain("3 parked dependencies");
    expect(report.caseProofHandoffDependencies.rows.map((row) => row.label)).toEqual([
      "Packet preview",
      "Staff review",
      "Delivery control",
      "Exchange path",
      "Production release"
    ]);
    expect(report.caseProofHandoffDependencies.rows.find((row) => row.label === "Staff review")).toMatchObject({
      value: "Needs review",
      statusLabel: "Review dependency"
    });
    expect(report.caseProofHandoffDependencies.rows.find((row) => row.label === "Exchange path")).toMatchObject({
      value: "Blocked",
      statusLabel: "Parked dependency"
    });
    expect(report.caseProofHandoffDependencies.safetyNote).toContain("delivery action");
    expect(report.caseProofHandoffDependencies.safetyNote).toContain("external transfer");
    expect(report.caseProofHandoffDependencies.safetyNote).toContain("production release");
    expect(report.textBody).not.toContain("Synthetic handoff dependencies");
    expect(report.caseProofHandoffReviewState.summaryLabel).toBe("Synthetic handoff review-state");
    expect(report.caseProofHandoffReviewState.summaryValue).toBe("Preview only");
    expect(report.caseProofHandoffReviewState.summaryNote).toContain("1 review area clear");
    expect(report.caseProofHandoffReviewState.summaryNote).toContain("1 need review");
    expect(report.caseProofHandoffReviewState.summaryNote).toContain("3 parked review areas");
    expect(report.caseProofHandoffReviewState.rows.map((row) => row.label)).toEqual([
      "Packet review",
      "Staff note review",
      "Delivery review",
      "Exchange review",
      "Production review"
    ]);
    expect(report.caseProofHandoffReviewState.rows.find((row) => row.label === "Staff note review")).toMatchObject({
      value: "Needs review",
      statusLabel: "Review open"
    });
    expect(report.caseProofHandoffReviewState.rows.find((row) => row.label === "Exchange review")).toMatchObject({
      value: "Blocked",
      statusLabel: "Parked review"
    });
    expect(report.caseProofHandoffReviewState.safetyNote).toContain("review action");
    expect(report.caseProofHandoffReviewState.safetyNote).toContain("external transfer");
    expect(report.caseProofHandoffReviewState.safetyNote).toContain("production review");
    expect(report.textBody).not.toContain("Synthetic handoff review-state");
    expect(report.caseProofHandoffExceptions.summaryLabel).toBe("Synthetic handoff exceptions");
    expect(report.caseProofHandoffExceptions.summaryValue).toBe("Preview only");
    expect(report.caseProofHandoffExceptions.summaryNote).toContain("1 exception area clear");
    expect(report.caseProofHandoffExceptions.summaryNote).toContain("1 need review");
    expect(report.caseProofHandoffExceptions.summaryNote).toContain("3 parked exception areas");
    expect(report.caseProofHandoffExceptions.rows.map((row) => row.label)).toEqual([
      "Packet exception check",
      "Staff note exception",
      "Delivery exception",
      "Exchange exception",
      "Production exception"
    ]);
    expect(report.caseProofHandoffExceptions.rows.find((row) => row.label === "Staff note exception")).toMatchObject({
      value: "Needs review",
      statusLabel: "Review exception"
    });
    expect(report.caseProofHandoffExceptions.rows.find((row) => row.label === "Exchange exception")).toMatchObject({
      value: "Blocked",
      statusLabel: "Parked exception"
    });
    expect(report.caseProofHandoffExceptions.safetyNote).toContain("exception action");
    expect(report.caseProofHandoffExceptions.safetyNote).toContain("external transfer");
    expect(report.caseProofHandoffExceptions.safetyNote).toContain("production exception");
    expect(report.textBody).not.toContain("Synthetic handoff exceptions");
    expect(report.caseProofHandoffCompletion.summaryLabel).toBe("Synthetic handoff completion");
    expect(report.caseProofHandoffCompletion.summaryValue).toBe("Preview only");
    expect(report.caseProofHandoffCompletion.summaryNote).toContain("1 completion area clear");
    expect(report.caseProofHandoffCompletion.summaryNote).toContain("1 need review");
    expect(report.caseProofHandoffCompletion.summaryNote).toContain("3 parked completion areas");
    expect(report.caseProofHandoffCompletion.rows.map((row) => row.label)).toEqual([
      "Packet completion check",
      "Staff note completion",
      "Delivery completion",
      "Exchange completion",
      "Production completion"
    ]);
    expect(report.caseProofHandoffCompletion.rows.find((row) => row.label === "Staff note completion")).toMatchObject({
      value: "Needs review",
      statusLabel: "Review completion"
    });
    expect(report.caseProofHandoffCompletion.rows.find((row) => row.label === "Exchange completion")).toMatchObject({
      value: "Blocked",
      statusLabel: "Parked completion"
    });
    expect(report.caseProofHandoffCompletion.safetyNote).toContain("completion action");
    expect(report.caseProofHandoffCompletion.safetyNote).toContain("external transfer");
    expect(report.caseProofHandoffCompletion.safetyNote).toContain("production completion");
    expect(report.textBody).not.toContain("Synthetic handoff completion");
    expect(report.caseProofHandoffOutcome.summaryLabel).toBe("Synthetic handoff outcome");
    expect(report.caseProofHandoffOutcome.summaryValue).toBe("Preview only");
    expect(report.caseProofHandoffOutcome.summaryNote).toContain("1 outcome area clear");
    expect(report.caseProofHandoffOutcome.summaryNote).toContain("1 need review");
    expect(report.caseProofHandoffOutcome.summaryNote).toContain("3 parked outcome areas");
    expect(report.caseProofHandoffOutcome.rows.map((row) => row.label)).toEqual([
      "Packet outcome check",
      "Staff note outcome",
      "Delivery outcome",
      "Exchange outcome",
      "Production outcome"
    ]);
    expect(report.caseProofHandoffOutcome.rows.find((row) => row.label === "Staff note outcome")).toMatchObject({
      value: "Needs review",
      statusLabel: "Review outcome"
    });
    expect(report.caseProofHandoffOutcome.rows.find((row) => row.label === "Exchange outcome")).toMatchObject({
      value: "Blocked",
      statusLabel: "Parked outcome"
    });
    expect(report.caseProofHandoffOutcome.safetyNote).toContain("outcome action");
    expect(report.caseProofHandoffOutcome.safetyNote).toContain("external transfer");
    expect(report.caseProofHandoffOutcome.safetyNote).toContain("production outcome");
    expect(report.textBody).not.toContain("Synthetic handoff outcome");
    expect(report.caseProofHandoffReadinessToRoute.summaryLabel).toBe("Synthetic handoff readiness-to-route");
    expect(report.caseProofHandoffReadinessToRoute.summaryValue).toBe("Preview only");
    expect(report.caseProofHandoffReadinessToRoute.summaryNote).toContain("1 readiness item clear");
    expect(report.caseProofHandoffReadinessToRoute.summaryNote).toContain("1 need review");
    expect(report.caseProofHandoffReadinessToRoute.summaryNote).toContain("3 parked items");
    expect(report.caseProofHandoffReadinessToRoute.rows.map((row) => row.label)).toEqual([
      "Packet route readiness",
      "Staff note route readiness",
      "Delivery route readiness",
      "Exchange route readiness",
      "Production route readiness"
    ]);
    expect(report.caseProofHandoffReadinessToRoute.rows.find((row) => row.label === "Staff note route readiness")).toMatchObject({
      value: "Needs review",
      statusLabel: "Review readiness"
    });
    expect(report.caseProofHandoffReadinessToRoute.rows.find((row) => row.label === "Exchange route readiness")).toMatchObject({
      value: "Blocked",
      statusLabel: "Parked readiness"
    });
    expect(report.caseProofHandoffReadinessToRoute.safetyNote).toContain("public links");
    expect(report.caseProofHandoffReadinessToRoute.safetyNote).toContain("operational routing");
    expect(report.textBody).not.toContain("Synthetic handoff readiness-to-route");

    expect(report.caseProofHandoffRouteBlocker.summaryLabel).toBe("Synthetic handoff route blockers");
    expect(report.caseProofHandoffRouteBlocker.summaryValue).toBe("Preview only");
    expect(report.caseProofHandoffRouteBlocker.summaryNote).toContain("1 blocker check clear");
    expect(report.caseProofHandoffRouteBlocker.summaryNote).toContain("1 need review");
    expect(report.caseProofHandoffRouteBlocker.summaryNote).toContain("3 parked blockers");
    expect(report.caseProofHandoffRouteBlocker.rows.map((row) => row.label)).toEqual([
      "Packet route blocker check",
      "Staff note route blocker",
      "Delivery route blocker",
      "Exchange route blocker",
      "Production route blocker"
    ]);
    expect(report.caseProofHandoffRouteBlocker.rows.find((row) => row.label === "Staff note route blocker")).toMatchObject({
      value: "Needs review",
      statusLabel: "Review route blocker"
    });
    expect(report.caseProofHandoffRouteBlocker.rows.find((row) => row.label === "Exchange route blocker")).toMatchObject({
      value: "Blocked",
      statusLabel: "Parked route blocker"
    });
    expect(report.caseProofHandoffRouteBlocker.safetyNote).toContain("public links");
    expect(report.caseProofHandoffRouteBlocker.safetyNote).toContain("operational routing");
    expect(report.textBody).not.toContain("Synthetic handoff route blockers");

    expect(report.caseProofHandoffRouteChoice.summaryLabel).toBe("Synthetic handoff route choices");
    expect(report.caseProofHandoffRouteChoice.summaryValue).toBe("Preview only");
    expect(report.caseProofHandoffRouteChoice.summaryNote).toContain("1 route choice clear");
    expect(report.caseProofHandoffRouteChoice.summaryNote).toContain("1 need review");
    expect(report.caseProofHandoffRouteChoice.summaryNote).toContain("3 parked choices");
    expect(report.caseProofHandoffRouteChoice.rows.map((row) => row.label)).toEqual([
      "Packet route choice",
      "Staff note route choice",
      "Delivery route choice",
      "Exchange route choice",
      "Production route choice"
    ]);
    expect(report.caseProofHandoffRouteChoice.rows.find((row) => row.label === "Staff note route choice")).toMatchObject({
      value: "Needs review",
      statusLabel: "Review route choice"
    });
    expect(report.caseProofHandoffRouteChoice.rows.find((row) => row.label === "Exchange route choice")).toMatchObject({
      value: "Blocked",
      statusLabel: "Parked route choice"
    });
    expect(report.caseProofHandoffRouteChoice.safetyNote).toContain("public links");
    expect(report.caseProofHandoffRouteChoice.safetyNote).toContain("operational routing");
    expect(report.textBody).not.toContain("Synthetic handoff route choices");

    expect(report.caseProofHandoffRouteReview.summaryLabel).toBe("Synthetic handoff route reviews");
    expect(report.caseProofHandoffRouteReview.summaryValue).toBe("Preview only");
    expect(report.caseProofHandoffRouteReview.summaryNote).toContain("1 route review clear");
    expect(report.caseProofHandoffRouteReview.summaryNote).toContain("1 need review");
    expect(report.caseProofHandoffRouteReview.summaryNote).toContain("3 parked reviews");
    expect(report.caseProofHandoffRouteReview.rows.map((row) => row.label)).toEqual([
      "Packet route review",
      "Staff note route review",
      "Delivery route review",
      "Exchange route review",
      "Production route review"
    ]);
    expect(report.caseProofHandoffRouteReview.rows.find((row) => row.label === "Staff note route review")).toMatchObject({
      value: "Needs review",
      statusLabel: "Review route review"
    });
    expect(report.caseProofHandoffRouteReview.rows.find((row) => row.label === "Exchange route review")).toMatchObject({
      value: "Blocked",
      statusLabel: "Parked route review"
    });
    expect(report.caseProofHandoffRouteReview.safetyNote).toContain("public links");
    expect(report.caseProofHandoffRouteReview.safetyNote).toContain("operational routing");
    expect(report.textBody).not.toContain("Synthetic handoff route reviews");

    expect(report.caseProofHandoffRouteConfirmation.summaryLabel).toBe("Synthetic handoff route confirmations");
    expect(report.caseProofHandoffRouteConfirmation.summaryValue).toBe("Preview only");
    expect(report.caseProofHandoffRouteConfirmation.summaryNote).toContain("1 route confirmation clear");
    expect(report.caseProofHandoffRouteConfirmation.summaryNote).toContain("1 need review");
    expect(report.caseProofHandoffRouteConfirmation.summaryNote).toContain("3 parked confirmations");
    expect(report.caseProofHandoffRouteConfirmation.rows.map((row) => row.label)).toEqual([
      "Packet route confirmation",
      "Staff note route confirmation",
      "Delivery route confirmation",
      "Exchange route confirmation",
      "Production route confirmation"
    ]);
    expect(report.caseProofHandoffRouteConfirmation.rows.find((row) => row.label === "Staff note route confirmation")).toMatchObject({
      value: "Needs review",
      statusLabel: "Review route confirmation"
    });
    expect(report.caseProofHandoffRouteConfirmation.rows.find((row) => row.label === "Exchange route confirmation")).toMatchObject({
      value: "Blocked",
      statusLabel: "Parked route confirmation"
    });
    expect(report.caseProofHandoffRouteConfirmation.safetyNote).toContain("public links");
    expect(report.caseProofHandoffRouteConfirmation.safetyNote).toContain("operational routing");
    expect(report.textBody).not.toContain("Synthetic handoff route confirmations");

    expect(report.caseProofHandoffRouteReadinessReview.summaryLabel).toBe("Synthetic handoff route-readiness reviews");
    expect(report.caseProofHandoffRouteReadinessReview.summaryValue).toBe("Preview only");
    expect(report.caseProofHandoffRouteReadinessReview.summaryNote).toContain("1 route-readiness review ready");
    expect(report.caseProofHandoffRouteReadinessReview.summaryNote).toContain("1 need review");
    expect(report.caseProofHandoffRouteReadinessReview.summaryNote).toContain("3 parked reviews");
    expect(report.caseProofHandoffRouteReadinessReview.rows.map((row) => row.label)).toEqual([
      "Packet route-readiness review preview",
      "Staff note route-readiness review preview",
      "Delivery route-readiness review preview",
      "Exchange route-readiness review preview",
      "Production route-readiness review preview"
    ]);
    expect(report.caseProofHandoffRouteReadinessReview.rows.find((row) => row.label === "Staff note route-readiness review preview")).toMatchObject({
      value: "Review needed",
      statusLabel: "Review route-readiness review"
    });
    expect(report.caseProofHandoffRouteReadinessReview.rows.find((row) => row.label === "Exchange route-readiness review preview")).toMatchObject({
      value: "Parked",
      statusLabel: "Parked route-readiness review"
    });
    expect(report.caseProofHandoffRouteReadinessReview.safetyNote).toContain("public links");
    expect(report.caseProofHandoffRouteReadinessReview.safetyNote).toContain("operational routing");
    expect(report.textBody).not.toContain("Synthetic handoff route-readiness reviews");

    expect(report.caseProofHandoffRoutePreflight.summaryLabel).toBe("Synthetic handoff route preflights");
    expect(report.caseProofHandoffRoutePreflight.summaryValue).toBe("Preview only");
    expect(report.caseProofHandoffRoutePreflight.summaryNote).toContain("1 route-preflight ready");
    expect(report.caseProofHandoffRoutePreflight.summaryNote).toContain("1 need review");
    expect(report.caseProofHandoffRoutePreflight.summaryNote).toContain("3 parked preflights");
    expect(report.caseProofHandoffRoutePreflight.rows.map((row) => row.label)).toEqual([
      "Packet route-preflight preview",
      "Staff note route-preflight preview",
      "Delivery route-preflight preview",
      "Exchange route-preflight preview",
      "Production route-preflight preview"
    ]);
    expect(report.caseProofHandoffRoutePreflight.rows.find((row) => row.label === "Staff note route-preflight preview")).toMatchObject({
      value: "Review needed",
      statusLabel: "Review route-preflight"
    });
    expect(report.caseProofHandoffRoutePreflight.rows.find((row) => row.label === "Exchange route-preflight preview")).toMatchObject({
      value: "Parked",
      statusLabel: "Parked route-preflight"
    });
    expect(report.caseProofHandoffRoutePreflight.safetyNote).toContain("public links");
    expect(report.caseProofHandoffRoutePreflight.safetyNote).toContain("operational routing");
    expect(report.textBody).not.toContain("Synthetic handoff route preflights");

    expect(report.caseProofHandoffRouteFinalCheck.summaryLabel).toBe("Synthetic handoff route final checks");
    expect(report.caseProofHandoffRouteFinalCheck.summaryValue).toBe("Preview only");
    expect(report.caseProofHandoffRouteFinalCheck.summaryNote).toContain("1 route-final-check visible");
    expect(report.caseProofHandoffRouteFinalCheck.summaryNote).toContain("1 open item");
    expect(report.caseProofHandoffRouteFinalCheck.summaryNote).toContain("2 parked final-checks");
    expect(report.caseProofHandoffRouteFinalCheck.summaryNote).toContain("1 outside demo");
    expect(report.caseProofHandoffRouteFinalCheck.rows.map((row) => row.label)).toEqual([
      "Packet route-final-check preview",
      "Staff note route-final-check preview",
      "Delivery route-final-check preview",
      "Exchange route-final-check preview",
      "Production route-final-check preview"
    ]);
    expect(report.caseProofHandoffRouteFinalCheck.rows.find((row) => row.label === "Staff note route-final-check preview")).toMatchObject({
      value: "Open item",
      statusLabel: "Review route-final-check"
    });
    expect(report.caseProofHandoffRouteFinalCheck.rows.find((row) => row.label === "Exchange route-final-check preview")).toMatchObject({
      value: "Parked",
      statusLabel: "Parked route-final-check"
    });
    expect(report.caseProofHandoffRouteFinalCheck.safetyNote).toContain("public links");
    expect(report.caseProofHandoffRouteFinalCheck.safetyNote).toContain("operational routing");
    expect(report.textBody).not.toContain("Synthetic handoff route final checks");

    expect(report.caseProofHandoffRouteSummaryCard.summaryLabel).toBe("Synthetic handoff route summary cards");
    expect(report.caseProofHandoffRouteSummaryCard.summaryValue).toBe("Preview only");
    expect(report.caseProofHandoffRouteSummaryCard.summaryNote).toContain("1 route-summary-card visible");
    expect(report.caseProofHandoffRouteSummaryCard.summaryNote).toContain("1 open item");
    expect(report.caseProofHandoffRouteSummaryCard.summaryNote).toContain("2 parked summary-cards");
    expect(report.caseProofHandoffRouteSummaryCard.summaryNote).toContain("1 outside demo");
    expect(report.caseProofHandoffRouteSummaryCard.rows.map((row) => row.label)).toEqual([
      "Packet route-summary-card preview",
      "Staff note route-summary-card preview",
      "Delivery route-summary-card preview",
      "Exchange route-summary-card preview",
      "Production route-summary-card preview"
    ]);
    expect(report.caseProofHandoffRouteSummaryCard.rows.find((row) => row.label === "Staff note route-summary-card preview")).toMatchObject({
      value: "Open item",
      statusLabel: "Review route-summary-card"
    });
    expect(report.caseProofHandoffRouteSummaryCard.rows.find((row) => row.label === "Exchange route-summary-card preview")).toMatchObject({
      value: "Parked",
      statusLabel: "Parked route-summary-card"
    });
    expect(report.caseProofHandoffRouteSummaryCard.safetyNote).toContain("public links");
    expect(report.caseProofHandoffRouteSummaryCard.safetyNote).toContain("operational routing");
    expect(report.textBody).not.toContain("Synthetic handoff route summary cards");

    expect(report.caseProofHandoffRouteSummaryDetail.summaryLabel).toBe("Synthetic handoff route-summary-details");
    expect(report.caseProofHandoffRouteSummaryDetail.summaryValue).toBe("Preview only");
    expect(report.caseProofHandoffRouteSummaryDetail.summaryNote).toContain("1 route-summary-detail visible");
    expect(report.caseProofHandoffRouteSummaryDetail.summaryNote).toContain("1 open item");
    expect(report.caseProofHandoffRouteSummaryDetail.summaryNote).toContain("2 parked summary-details");
    expect(report.caseProofHandoffRouteSummaryDetail.summaryNote).toContain("1 outside demo");
    expect(report.caseProofHandoffRouteSummaryDetail.rows.map((row) => row.label)).toEqual([
      "Packet route-summary-detail preview",
      "Staff note route-summary-detail preview",
      "Delivery route-summary-detail preview",
      "Exchange route-summary-detail preview",
      "Production route-summary-detail preview"
    ]);
    expect(report.caseProofHandoffRouteSummaryDetail.rows.find((row) => row.label === "Staff note route-summary-detail preview")).toMatchObject({
      value: "Open item",
      statusLabel: "Review route-summary-detail"
    });
    expect(report.caseProofHandoffRouteSummaryDetail.rows.find((row) => row.label === "Exchange route-summary-detail preview")).toMatchObject({
      value: "Parked",
      statusLabel: "Parked route-summary-detail"
    });
    expect(report.caseProofHandoffRouteSummaryDetail.safetyNote).toContain("public links");
    expect(report.caseProofHandoffRouteSummaryDetail.safetyNote).toContain("operational routing");
    expect(report.textBody).not.toContain("Synthetic handoff route-summary-details");

    expect(report.caseProofHandoffRouteSummaryNote.summaryLabel).toBe("Synthetic handoff route-summary-notes");
    expect(report.caseProofHandoffRouteSummaryNote.summaryValue).toBe("Preview only");
    expect(report.caseProofHandoffRouteSummaryNote.summaryNote).toContain("1 route-summary-note visible");
    expect(report.caseProofHandoffRouteSummaryNote.summaryNote).toContain("1 open item");
    expect(report.caseProofHandoffRouteSummaryNote.summaryNote).toContain("2 parked summary-notes");
    expect(report.caseProofHandoffRouteSummaryNote.summaryNote).toContain("1 outside demo");
    expect(report.caseProofHandoffRouteSummaryNote.rows.map((row) => row.label)).toEqual([
      "Packet route-summary-note preview",
      "Staff note route-summary-note preview",
      "Delivery route-summary-note preview",
      "Exchange route-summary-note preview",
      "Production route-summary-note preview"
    ]);
    expect(report.caseProofHandoffRouteSummaryNote.rows.find((row) => row.label === "Staff note route-summary-note preview")).toMatchObject({
      value: "Open item",
      statusLabel: "Review route-summary-note"
    });
    expect(report.caseProofHandoffRouteSummaryNote.rows.find((row) => row.label === "Exchange route-summary-note preview")).toMatchObject({
      value: "Parked",
      statusLabel: "Parked route-summary-note"
    });
    expect(report.caseProofHandoffRouteSummaryNote.safetyNote).toContain("public links");
    expect(report.caseProofHandoffRouteSummaryNote.safetyNote).toContain("operational routing");
    expect(report.textBody).not.toContain("Synthetic handoff route-summary-notes");

    expect(report.caseProofHandoffRouteSummaryStatus.summaryLabel).toBe("Synthetic handoff route-summary-statuses");
    expect(report.caseProofHandoffRouteSummaryStatus.summaryValue).toBe("Preview only");
    expect(report.caseProofHandoffRouteSummaryStatus.summaryNote).toContain("1 route-summary-status visible");
    expect(report.caseProofHandoffRouteSummaryStatus.summaryNote).toContain("1 open item");
    expect(report.caseProofHandoffRouteSummaryStatus.summaryNote).toContain("2 parked summary-statuses");
    expect(report.caseProofHandoffRouteSummaryStatus.summaryNote).toContain("1 outside demo");
    expect(report.caseProofHandoffRouteSummaryStatus.rows.map((row) => row.label)).toEqual([
      "Packet route-summary-status preview",
      "Staff note route-summary-status preview",
      "Delivery route-summary-status preview",
      "Exchange route-summary-status preview",
      "Production route-summary-status preview"
    ]);
    expect(report.caseProofHandoffRouteSummaryStatus.rows.find((row) => row.label === "Staff note route-summary-status preview")).toMatchObject({
      value: "Open item",
      statusLabel: "Review route-summary-status"
    });
    expect(report.caseProofHandoffRouteSummaryStatus.rows.find((row) => row.label === "Exchange route-summary-status preview")).toMatchObject({
      value: "Parked",
      statusLabel: "Parked route-summary-status"
    });
    expect(report.caseProofHandoffRouteSummaryStatus.safetyNote).toContain("public links");
    expect(report.caseProofHandoffRouteSummaryStatus.safetyNote).toContain("operational routing");
    expect(report.textBody).not.toContain("Synthetic handoff route-summary-statuses");

    expect(report.caseProofHandoffRouteSummaryVerdict.summaryLabel).toBe("Synthetic handoff route-summary-verdicts");
    expect(report.caseProofHandoffRouteSummaryVerdict.summaryValue).toBe("Preview only");
    expect(report.caseProofHandoffRouteSummaryVerdict.summaryNote).toContain("1 route-summary-verdict visible");
    expect(report.caseProofHandoffRouteSummaryVerdict.summaryNote).toContain("1 open item");
    expect(report.caseProofHandoffRouteSummaryVerdict.summaryNote).toContain("2 parked summary-verdicts");
    expect(report.caseProofHandoffRouteSummaryVerdict.summaryNote).toContain("1 outside demo");
    expect(report.caseProofHandoffRouteSummaryVerdict.rows.map((row) => row.label)).toEqual([
      "Packet route-summary-verdict preview",
      "Staff note route-summary-verdict preview",
      "Delivery route-summary-verdict preview",
      "Exchange route-summary-verdict preview",
      "Production route-summary-verdict preview"
    ]);
    expect(report.caseProofHandoffRouteSummaryVerdict.rows.find((row) => row.label === "Staff note route-summary-verdict preview")).toMatchObject({
      value: "Open item",
      statusLabel: "Review route-summary-verdict"
    });
    expect(report.caseProofHandoffRouteSummaryVerdict.rows.find((row) => row.label === "Exchange route-summary-verdict preview")).toMatchObject({
      value: "Parked",
      statusLabel: "Parked route-summary-verdict"
    });
    expect(report.caseProofHandoffRouteSummaryVerdict.safetyNote).toContain("public links");
    expect(report.caseProofHandoffRouteSummaryVerdict.safetyNote).toContain("operational routing");
    expect(report.textBody).not.toContain("Synthetic handoff route-summary-verdicts");

    expect(report.caseProofHandoffRouteSummaryDecision.summaryLabel).toBe("Synthetic handoff route-summary-decisions");
    expect(report.caseProofHandoffRouteSummaryDecision.summaryValue).toBe("Preview only");
    expect(report.caseProofHandoffRouteSummaryDecision.summaryNote).toContain("1 route-summary-decision visible");
    expect(report.caseProofHandoffRouteSummaryDecision.summaryNote).toContain("1 open item");
    expect(report.caseProofHandoffRouteSummaryDecision.summaryNote).toContain("2 parked summary-decisions");
    expect(report.caseProofHandoffRouteSummaryDecision.summaryNote).toContain("1 outside demo");
    expect(report.caseProofHandoffRouteSummaryDecision.rows.map((row) => row.label)).toEqual([
      "Packet route-summary-decision preview",
      "Staff note route-summary-decision preview",
      "Delivery route-summary-decision preview",
      "Exchange route-summary-decision preview",
      "Production route-summary-decision preview"
    ]);
    expect(report.caseProofHandoffRouteSummaryDecision.rows.find((row) => row.label === "Staff note route-summary-decision preview")).toMatchObject({
      value: "Open item",
      statusLabel: "Review route-summary-decision"
    });
    expect(report.caseProofHandoffRouteSummaryDecision.rows.find((row) => row.label === "Exchange route-summary-decision preview")).toMatchObject({
      value: "Parked",
      statusLabel: "Parked route-summary-decision"
    });
    expect(report.caseProofHandoffRouteSummaryDecision.safetyNote).toContain("public links");
    expect(report.caseProofHandoffRouteSummaryDecision.safetyNote).toContain("operational routing");
    expect(report.textBody).not.toContain("Synthetic handoff route-summary-decisions");

    expect(report.caseProofHandoffRouteSummaryStaffReview.summaryLabel).toBe("Synthetic handoff route-summary-staff-reviews");
    expect(report.caseProofHandoffRouteSummaryStaffReview.summaryValue).toBe("Preview only");
    expect(report.caseProofHandoffRouteSummaryStaffReview.summaryNote).toContain("1 route-summary-staff-review visible");
    expect(report.caseProofHandoffRouteSummaryStaffReview.summaryNote).toContain("1 open item");
    expect(report.caseProofHandoffRouteSummaryStaffReview.summaryNote).toContain("2 parked summary-staff-reviews");
    expect(report.caseProofHandoffRouteSummaryStaffReview.summaryNote).toContain("1 outside demo");
    expect(report.caseProofHandoffRouteSummaryStaffReview.rows.map((row) => row.label)).toEqual([
      "Packet route-summary-staff-review preview",
      "Staff note route-summary-staff-review preview",
      "Delivery route-summary-staff-review preview",
      "Exchange route-summary-staff-review preview",
      "Production route-summary-staff-review preview"
    ]);
    expect(
      report.caseProofHandoffRouteSummaryStaffReview.rows.find(
        (row) => row.label === "Staff note route-summary-staff-review preview"
      )
    ).toMatchObject({
      value: "Open item",
      statusLabel: "Review route-summary-staff-review"
    });
    expect(
      report.caseProofHandoffRouteSummaryStaffReview.rows.find(
        (row) => row.label === "Exchange route-summary-staff-review preview"
      )
    ).toMatchObject({
      value: "Parked",
      statusLabel: "Parked route-summary-staff-review"
    });
    expect(report.caseProofHandoffRouteSummaryStaffReview.safetyNote).toContain("public links");
    expect(report.caseProofHandoffRouteSummaryStaffReview.safetyNote).toContain("operational routing");
    expect(report.textBody).not.toContain("Synthetic handoff route-summary-staff-reviews");

    expect(report.caseProofHandoffRouteSummaryFollowUp.summaryLabel).toBe("Synthetic handoff route-summary-follow-ups");
    expect(report.caseProofHandoffRouteSummaryFollowUp.summaryValue).toBe("Preview only");
    expect(report.caseProofHandoffRouteSummaryFollowUp.summaryNote).toContain("1 route-summary-follow-up visible");
    expect(report.caseProofHandoffRouteSummaryFollowUp.summaryNote).toContain("1 open item");
    expect(report.caseProofHandoffRouteSummaryFollowUp.summaryNote).toContain("2 parked summary-follow-ups");
    expect(report.caseProofHandoffRouteSummaryFollowUp.summaryNote).toContain("1 outside demo");
    expect(report.caseProofHandoffRouteSummaryFollowUp.rows.map((row) => row.label)).toEqual([
      "Packet route-summary-follow-up preview",
      "Staff note route-summary-follow-up preview",
      "Delivery route-summary-follow-up preview",
      "Exchange route-summary-follow-up preview",
      "Production route-summary-follow-up preview"
    ]);
    expect(
      report.caseProofHandoffRouteSummaryFollowUp.rows.find(
        (row) => row.label === "Staff note route-summary-follow-up preview"
      )
    ).toMatchObject({
      value: "Open item",
      statusLabel: "Review route-summary-follow-up"
    });
    expect(
      report.caseProofHandoffRouteSummaryFollowUp.rows.find(
        (row) => row.label === "Exchange route-summary-follow-up preview"
      )
    ).toMatchObject({
      value: "Parked",
      statusLabel: "Parked route-summary-follow-up"
    });
    expect(report.caseProofHandoffRouteSummaryFollowUp.safetyNote).toContain("public links");
    expect(report.caseProofHandoffRouteSummaryFollowUp.safetyNote).toContain("operational routing");
    expect(report.textBody).not.toContain("Synthetic handoff route-summary-follow-ups");

    expect(report.caseProofHandoffRouteSummaryWatchlist.summaryLabel).toBe("Synthetic handoff route-summary-watchlists");
    expect(report.caseProofHandoffRouteSummaryWatchlist.summaryValue).toBe("Preview only");
    expect(report.caseProofHandoffRouteSummaryWatchlist.summaryNote).toContain("1 route-summary-watchlist visible");
    expect(report.caseProofHandoffRouteSummaryWatchlist.summaryNote).toContain("1 open item");
    expect(report.caseProofHandoffRouteSummaryWatchlist.summaryNote).toContain("2 parked summary-watchlists");
    expect(report.caseProofHandoffRouteSummaryWatchlist.summaryNote).toContain("1 outside demo");
    expect(report.caseProofHandoffRouteSummaryWatchlist.rows.map((row) => row.label)).toEqual([
      "Packet route-summary-watchlist preview",
      "Staff note route-summary-watchlist preview",
      "Delivery route-summary-watchlist preview",
      "Exchange route-summary-watchlist preview",
      "Production route-summary-watchlist preview"
    ]);
    expect(
      report.caseProofHandoffRouteSummaryWatchlist.rows.find(
        (row) => row.label === "Staff note route-summary-watchlist preview"
      )
    ).toMatchObject({
      value: "Open item",
      statusLabel: "Review route-summary-watchlist"
    });
    expect(
      report.caseProofHandoffRouteSummaryWatchlist.rows.find(
        (row) => row.label === "Exchange route-summary-watchlist preview"
      )
    ).toMatchObject({
      value: "Parked",
      statusLabel: "Parked route-summary-watchlist"
    });
    expect(report.caseProofHandoffRouteSummaryWatchlist.safetyNote).toContain("public links");
    expect(report.caseProofHandoffRouteSummaryWatchlist.safetyNote).toContain("operational routing");
    expect(report.textBody).not.toContain("Synthetic handoff route-summary-watchlists");

    expect(report.caseProofHandoffRouteSummaryAttention.summaryLabel).toBe("Synthetic handoff route-summary-attentions");
    expect(report.caseProofHandoffRouteSummaryAttention.summaryValue).toBe("Preview only");
    expect(report.caseProofHandoffRouteSummaryAttention.summaryNote).toContain("1 route-summary-attention visible");
    expect(report.caseProofHandoffRouteSummaryAttention.summaryNote).toContain("1 open item");
    expect(report.caseProofHandoffRouteSummaryAttention.summaryNote).toContain("2 parked summary-attentions");
    expect(report.caseProofHandoffRouteSummaryAttention.summaryNote).toContain("1 outside demo");
    expect(report.caseProofHandoffRouteSummaryAttention.rows.map((row) => row.label)).toEqual([
      "Packet route-summary-attention preview",
      "Staff note route-summary-attention preview",
      "Delivery route-summary-attention preview",
      "Exchange route-summary-attention preview",
      "Production route-summary-attention preview"
    ]);
    expect(
      report.caseProofHandoffRouteSummaryAttention.rows.find(
        (row) => row.label === "Staff note route-summary-attention preview"
      )
    ).toMatchObject({
      value: "Open item",
      statusLabel: "Review route-summary-attention"
    });
    expect(
      report.caseProofHandoffRouteSummaryAttention.rows.find(
        (row) => row.label === "Exchange route-summary-attention preview"
      )
    ).toMatchObject({
      value: "Parked",
      statusLabel: "Parked route-summary-attention"
    });
    expect(report.caseProofHandoffRouteSummaryAttention.safetyNote).toContain("public links");
    expect(report.caseProofHandoffRouteSummaryAttention.safetyNote).toContain("operational routing");
    expect(report.textBody).not.toContain("Synthetic handoff route-summary-attentions");

    expect(report.caseProofHandoffRouteSummaryEscalation.summaryLabel).toBe("Synthetic handoff route-summary-escalations");
    expect(report.caseProofHandoffRouteSummaryEscalation.summaryValue).toBe("Preview only");
    expect(report.caseProofHandoffRouteSummaryEscalation.summaryNote).toContain("1 route-summary-escalation visible");
    expect(report.caseProofHandoffRouteSummaryEscalation.summaryNote).toContain("1 open item");
    expect(report.caseProofHandoffRouteSummaryEscalation.summaryNote).toContain("2 parked summary-escalations");
    expect(report.caseProofHandoffRouteSummaryEscalation.summaryNote).toContain("1 outside demo");
    expect(report.caseProofHandoffRouteSummaryEscalation.rows.map((row) => row.label)).toEqual([
      "Packet route-summary-escalation preview",
      "Staff note route-summary-escalation preview",
      "Delivery route-summary-escalation preview",
      "Exchange route-summary-escalation preview",
      "Production route-summary-escalation preview"
    ]);
    expect(
      report.caseProofHandoffRouteSummaryEscalation.rows.find(
        (row) => row.label === "Staff note route-summary-escalation preview"
      )
    ).toMatchObject({
      value: "Open item",
      statusLabel: "Review route-summary-escalation"
    });
    expect(
      report.caseProofHandoffRouteSummaryEscalation.rows.find(
        (row) => row.label === "Exchange route-summary-escalation preview"
      )
    ).toMatchObject({
      value: "Parked",
      statusLabel: "Parked route-summary-escalation"
    });
    expect(report.caseProofHandoffRouteSummaryEscalation.safetyNote).toContain("public links");
    expect(report.caseProofHandoffRouteSummaryEscalation.safetyNote).toContain("operational routing");
    expect(report.textBody).not.toContain("Synthetic handoff route-summary-escalations");

    expect(report.caseProofHandoffRouteSummaryResolution.summaryLabel).toBe("Synthetic handoff route-summary-resolutions");
    expect(report.caseProofHandoffRouteSummaryResolution.summaryValue).toBe("Preview only");
    expect(report.caseProofHandoffRouteSummaryResolution.summaryNote).toContain("1 route-summary-resolution visible");
    expect(report.caseProofHandoffRouteSummaryResolution.summaryNote).toContain("1 open item");
    expect(report.caseProofHandoffRouteSummaryResolution.summaryNote).toContain("2 parked summary-resolutions");
    expect(report.caseProofHandoffRouteSummaryResolution.summaryNote).toContain("1 outside demo");
    expect(report.caseProofHandoffRouteSummaryResolution.rows.map((row) => row.label)).toEqual([
      "Packet route-summary-resolution preview",
      "Staff note route-summary-resolution preview",
      "Delivery route-summary-resolution preview",
      "Exchange route-summary-resolution preview",
      "Production route-summary-resolution preview"
    ]);
    expect(
      report.caseProofHandoffRouteSummaryResolution.rows.find(
        (row) => row.label === "Staff note route-summary-resolution preview"
      )
    ).toMatchObject({
      value: "Open item",
      statusLabel: "Review route-summary-resolution"
    });
    expect(
      report.caseProofHandoffRouteSummaryResolution.rows.find(
        (row) => row.label === "Exchange route-summary-resolution preview"
      )
    ).toMatchObject({
      value: "Parked",
      statusLabel: "Parked route-summary-resolution"
    });
    expect(report.caseProofHandoffRouteSummaryResolution.safetyNote).toContain("public links");
    expect(report.caseProofHandoffRouteSummaryResolution.safetyNote).toContain("operational routing");
    expect(report.textBody).not.toContain("Synthetic handoff route-summary-resolutions");

    expect(report.caseProofHandoffRouteSummaryClosure.summaryLabel).toBe("Synthetic handoff route-summary-closures");
    expect(report.caseProofHandoffRouteSummaryClosure.summaryValue).toBe("Preview only");
    expect(report.caseProofHandoffRouteSummaryClosure.summaryNote).toContain("1 route-summary-closure visible");
    expect(report.caseProofHandoffRouteSummaryClosure.summaryNote).toContain("1 open item");
    expect(report.caseProofHandoffRouteSummaryClosure.summaryNote).toContain("2 parked summary-closures");
    expect(report.caseProofHandoffRouteSummaryClosure.summaryNote).toContain("1 outside demo");
    expect(report.caseProofHandoffRouteSummaryClosure.rows.map((row) => row.label)).toEqual([
      "Packet route-summary-closure preview",
      "Staff note route-summary-closure preview",
      "Delivery route-summary-closure preview",
      "Exchange route-summary-closure preview",
      "Production route-summary-closure preview"
    ]);
    expect(
      report.caseProofHandoffRouteSummaryClosure.rows.find(
        (row) => row.label === "Staff note route-summary-closure preview"
      )
    ).toMatchObject({
      value: "Open item",
      statusLabel: "Review route-summary-closure"
    });
    expect(
      report.caseProofHandoffRouteSummaryClosure.rows.find(
        (row) => row.label === "Exchange route-summary-closure preview"
      )
    ).toMatchObject({
      value: "Parked",
      statusLabel: "Parked route-summary-closure"
    });
    expect(report.caseProofHandoffRouteSummaryClosure.safetyNote).toContain("public links");
    expect(report.caseProofHandoffRouteSummaryClosure.safetyNote).toContain("operational routing");
    expect(report.textBody).not.toContain("Synthetic handoff route-summary-closures");

    expect(report.caseProofHandoffRouteSummaryRecap.summaryLabel).toBe("Synthetic handoff route-summary-recaps");
    expect(report.caseProofHandoffRouteSummaryRecap.summaryValue).toBe("Preview only");
    expect(report.caseProofHandoffRouteSummaryRecap.summaryNote).toContain("1 route-summary-recap visible");
    expect(report.caseProofHandoffRouteSummaryRecap.summaryNote).toContain("1 open item");
    expect(report.caseProofHandoffRouteSummaryRecap.summaryNote).toContain("2 parked summary-recaps");
    expect(report.caseProofHandoffRouteSummaryRecap.summaryNote).toContain("1 outside demo");
    expect(report.caseProofHandoffRouteSummaryRecap.rows.map((row) => row.label)).toEqual([
      "Packet route-summary-recap preview",
      "Staff note route-summary-recap preview",
      "Delivery route-summary-recap preview",
      "Exchange route-summary-recap preview",
      "Production route-summary-recap preview"
    ]);
    expect(
      report.caseProofHandoffRouteSummaryRecap.rows.find(
        (row) => row.label === "Staff note route-summary-recap preview"
      )
    ).toMatchObject({
      value: "Open item",
      statusLabel: "Review route-summary-recap"
    });
    expect(
      report.caseProofHandoffRouteSummaryRecap.rows.find(
        (row) => row.label === "Exchange route-summary-recap preview"
      )
    ).toMatchObject({
      value: "Parked",
      statusLabel: "Parked route-summary-recap"
    });
    expect(report.caseProofHandoffRouteSummaryRecap.safetyNote).toContain("public links");
    expect(report.caseProofHandoffRouteSummaryRecap.safetyNote).toContain("operational routing");
    expect(report.textBody).not.toContain("Synthetic handoff route-summary-recaps");

    expect(report.caseProofHandoffRouteSummaryReadout.summaryLabel).toBe("Synthetic handoff route-summary-readouts");
    expect(report.caseProofHandoffRouteSummaryReadout.summaryValue).toBe("Preview only");
    expect(report.caseProofHandoffRouteSummaryReadout.summaryNote).toContain("1 route-summary-readout visible");
    expect(report.caseProofHandoffRouteSummaryReadout.summaryNote).toContain("1 open item");
    expect(report.caseProofHandoffRouteSummaryReadout.summaryNote).toContain("2 parked summary-readouts");
    expect(report.caseProofHandoffRouteSummaryReadout.summaryNote).toContain("1 outside demo");
    expect(report.caseProofHandoffRouteSummaryReadout.rows.map((row) => row.label)).toEqual([
      "Packet route-summary-readout preview",
      "Staff note route-summary-readout preview",
      "Delivery route-summary-readout preview",
      "Exchange route-summary-readout preview",
      "Production route-summary-readout preview"
    ]);
    expect(
      report.caseProofHandoffRouteSummaryReadout.rows.find(
        (row) => row.label === "Staff note route-summary-readout preview"
      )
    ).toMatchObject({
      value: "Open item",
      statusLabel: "Review route-summary-readout"
    });
    expect(
      report.caseProofHandoffRouteSummaryReadout.rows.find(
        (row) => row.label === "Exchange route-summary-readout preview"
      )
    ).toMatchObject({
      value: "Parked",
      statusLabel: "Parked route-summary-readout"
    });
    expect(report.caseProofHandoffRouteSummaryReadout.safetyNote).toContain("public links");
    expect(report.caseProofHandoffRouteSummaryReadout.safetyNote).toContain("operational routing");
    expect(report.textBody).not.toContain("Synthetic handoff route-summary-readouts");

    expect(report.caseProofHandoffRouteSummaryBrief.summaryLabel).toBe("Synthetic handoff route-summary-briefs");
    expect(report.caseProofHandoffRouteSummaryBrief.summaryValue).toBe("Preview only");
    expect(report.caseProofHandoffRouteSummaryBrief.summaryNote).toContain("1 route-summary-brief visible");
    expect(report.caseProofHandoffRouteSummaryBrief.summaryNote).toContain("1 open item");
    expect(report.caseProofHandoffRouteSummaryBrief.summaryNote).toContain("2 parked summary-briefs");
    expect(report.caseProofHandoffRouteSummaryBrief.summaryNote).toContain("1 outside demo");
    expect(report.caseProofHandoffRouteSummaryBrief.rows.map((row) => row.label)).toEqual([
      "Packet route-summary-brief preview",
      "Staff note route-summary-brief preview",
      "Delivery route-summary-brief preview",
      "Exchange route-summary-brief preview",
      "Production route-summary-brief preview"
    ]);
    expect(
      report.caseProofHandoffRouteSummaryBrief.rows.find(
        (row) => row.label === "Staff note route-summary-brief preview"
      )
    ).toMatchObject({
      value: "Open item",
      statusLabel: "Review route-summary-brief"
    });
    expect(
      report.caseProofHandoffRouteSummaryBrief.rows.find(
        (row) => row.label === "Exchange route-summary-brief preview"
      )
    ).toMatchObject({
      value: "Parked",
      statusLabel: "Parked route-summary-brief"
    });
    expect(report.caseProofHandoffRouteSummaryBrief.safetyNote).toContain("public links");
    expect(report.caseProofHandoffRouteSummaryBrief.safetyNote).toContain("operational routing");
    expect(report.textBody).not.toContain("Synthetic handoff route-summary-briefs");

    expect(report.caseProofHandoffRouteSummaryDigest.summaryLabel).toBe("Synthetic handoff route-summary-digests");
    expect(report.caseProofHandoffRouteSummaryDigest.summaryValue).toBe("Preview only");
    expect(report.caseProofHandoffRouteSummaryDigest.summaryNote).toContain("1 route-summary-digest visible");
    expect(report.caseProofHandoffRouteSummaryDigest.summaryNote).toContain("1 open item");
    expect(report.caseProofHandoffRouteSummaryDigest.summaryNote).toContain("2 parked summary-digests");
    expect(report.caseProofHandoffRouteSummaryDigest.summaryNote).toContain("1 outside demo");
    expect(report.caseProofHandoffRouteSummaryDigest.rows.map((row) => row.label)).toEqual([
      "Packet route-summary-digest preview",
      "Staff note route-summary-digest preview",
      "Delivery route-summary-digest preview",
      "Exchange route-summary-digest preview",
      "Production route-summary-digest preview"
    ]);
    expect(
      report.caseProofHandoffRouteSummaryDigest.rows.find(
        (row) => row.label === "Staff note route-summary-digest preview"
      )
    ).toMatchObject({
      value: "Open item",
      statusLabel: "Review route-summary-digest"
    });
    expect(
      report.caseProofHandoffRouteSummaryDigest.rows.find(
        (row) => row.label === "Exchange route-summary-digest preview"
      )
    ).toMatchObject({
      value: "Parked",
      statusLabel: "Parked route-summary-digest"
    });
    expect(report.caseProofHandoffRouteSummaryDigest.safetyNote).toContain("public links");
    expect(report.caseProofHandoffRouteSummaryDigest.safetyNote).toContain("operational routing");
    expect(report.textBody).not.toContain("Synthetic handoff route-summary-digests");

    expect(report.caseProofHandoffRouteSummarySnapshot.summaryLabel).toBe("Synthetic handoff route-summary-snapshots");
    expect(report.caseProofHandoffRouteSummarySnapshot.summaryValue).toBe("Preview only");
    expect(report.caseProofHandoffRouteSummarySnapshot.summaryNote).toContain("1 route-summary-snapshot visible");
    expect(report.caseProofHandoffRouteSummarySnapshot.summaryNote).toContain("1 open item");
    expect(report.caseProofHandoffRouteSummarySnapshot.summaryNote).toContain("2 parked summary-snapshots");
    expect(report.caseProofHandoffRouteSummarySnapshot.summaryNote).toContain("1 outside demo");
    expect(report.caseProofHandoffRouteSummarySnapshot.rows.map((row) => row.label)).toEqual([
      "Packet route-summary-snapshot preview",
      "Staff note route-summary-snapshot preview",
      "Delivery route-summary-snapshot preview",
      "Exchange route-summary-snapshot preview",
      "Production route-summary-snapshot preview"
    ]);
    expect(
      report.caseProofHandoffRouteSummarySnapshot.rows.find(
        (row) => row.label === "Staff note route-summary-snapshot preview"
      )
    ).toMatchObject({
      value: "Open item",
      statusLabel: "Review route-summary-snapshot"
    });
    expect(
      report.caseProofHandoffRouteSummarySnapshot.rows.find(
        (row) => row.label === "Exchange route-summary-snapshot preview"
      )
    ).toMatchObject({
      value: "Parked",
      statusLabel: "Parked route-summary-snapshot"
    });
    expect(report.caseProofHandoffRouteSummarySnapshot.safetyNote).toContain("public links");
    expect(report.caseProofHandoffRouteSummarySnapshot.safetyNote).toContain("operational routing");
    expect(report.textBody).not.toContain("Synthetic handoff route-summary-snapshots");

    expect(report.caseProofHandoffRouteSummaryOverview.summaryLabel).toBe("Synthetic handoff route-summary-overviews");
    expect(report.caseProofHandoffRouteSummaryOverview.summaryValue).toBe("Preview only");
    expect(report.caseProofHandoffRouteSummaryOverview.summaryNote).toContain("1 route-summary-overview visible");
    expect(report.caseProofHandoffRouteSummaryOverview.summaryNote).toContain("1 open item");
    expect(report.caseProofHandoffRouteSummaryOverview.summaryNote).toContain("2 parked summary-overviews");
    expect(report.caseProofHandoffRouteSummaryOverview.summaryNote).toContain("1 outside demo");
    expect(report.caseProofHandoffRouteSummaryOverview.rows.map((row) => row.label)).toEqual([
      "Packet route-summary-overview preview",
      "Staff note route-summary-overview preview",
      "Delivery route-summary-overview preview",
      "Exchange route-summary-overview preview",
      "Production route-summary-overview preview"
    ]);
    expect(
      report.caseProofHandoffRouteSummaryOverview.rows.find(
        (row) => row.label === "Staff note route-summary-overview preview"
      )
    ).toMatchObject({
      value: "Open item",
      statusLabel: "Review route-summary-overview"
    });
    expect(
      report.caseProofHandoffRouteSummaryOverview.rows.find(
        (row) => row.label === "Exchange route-summary-overview preview"
      )
    ).toMatchObject({
      value: "Parked",
      statusLabel: "Parked route-summary-overview"
    });
    expect(report.caseProofHandoffRouteSummaryOverview.safetyNote).toContain("public links");
    expect(report.caseProofHandoffRouteSummaryOverview.safetyNote).toContain("operational routing");
    expect(report.textBody).not.toContain("Synthetic handoff route-summary-overviews");

    expect(report.caseProofHandoffRouteSummaryState.summaryLabel).toBe("Synthetic handoff route-summary-states");
    expect(report.caseProofHandoffRouteSummaryState.summaryValue).toBe("Preview only");
    expect(report.caseProofHandoffRouteSummaryState.summaryNote).toContain("1 route-summary-state visible");
    expect(report.caseProofHandoffRouteSummaryState.summaryNote).toContain("1 open item");
    expect(report.caseProofHandoffRouteSummaryState.summaryNote).toContain("2 parked summary-states");
    expect(report.caseProofHandoffRouteSummaryState.summaryNote).toContain("1 outside demo");
    expect(report.caseProofHandoffRouteSummaryState.rows.map((row) => row.label)).toEqual([
      "Packet route-summary-state preview",
      "Staff note route-summary-state preview",
      "Delivery route-summary-state preview",
      "Exchange route-summary-state preview",
      "Production route-summary-state preview"
    ]);
    expect(
      report.caseProofHandoffRouteSummaryState.rows.find(
        (row) => row.label === "Staff note route-summary-state preview"
      )
    ).toMatchObject({
      value: "Open item",
      statusLabel: "Review route-summary-state"
    });
    expect(
      report.caseProofHandoffRouteSummaryState.rows.find(
        (row) => row.label === "Exchange route-summary-state preview"
      )
    ).toMatchObject({
      value: "Parked",
      statusLabel: "Parked route-summary-state"
    });
    expect(report.caseProofHandoffRouteSummaryState.safetyNote).toContain("public links");
    expect(report.caseProofHandoffRouteSummaryState.safetyNote).toContain("operational routing");
    expect(report.textBody).not.toContain("Synthetic handoff route-summary-states");

    expect(report.caseProofHandoffRouteSummaryQueue.summaryLabel).toBe("Synthetic handoff route-summary-queues");
    expect(report.caseProofHandoffRouteSummaryQueue.summaryValue).toBe("Preview only");
    expect(report.caseProofHandoffRouteSummaryQueue.summaryNote).toContain("1 route-summary-queue visible");
    expect(report.caseProofHandoffRouteSummaryQueue.summaryNote).toContain("1 open item");
    expect(report.caseProofHandoffRouteSummaryQueue.summaryNote).toContain("2 parked summary-queues");
    expect(report.caseProofHandoffRouteSummaryQueue.summaryNote).toContain("1 outside demo");
    expect(report.caseProofHandoffRouteSummaryQueue.rows.map((row) => row.label)).toEqual([
      "Packet route-summary-queue preview",
      "Staff note route-summary-queue preview",
      "Delivery route-summary-queue preview",
      "Exchange route-summary-queue preview",
      "Production route-summary-queue preview"
    ]);
    expect(
      report.caseProofHandoffRouteSummaryQueue.rows.find(
        (row) => row.label === "Staff note route-summary-queue preview"
      )
    ).toMatchObject({
      value: "Open item",
      statusLabel: "Review route-summary-queue"
    });
    expect(
      report.caseProofHandoffRouteSummaryQueue.rows.find(
        (row) => row.label === "Exchange route-summary-queue preview"
      )
    ).toMatchObject({
      value: "Parked",
      statusLabel: "Parked route-summary-queue"
    });
    expect(report.caseProofHandoffRouteSummaryQueue.safetyNote).toContain("public links");
    expect(report.caseProofHandoffRouteSummaryQueue.safetyNote).toContain("operational routing");
    expect(report.textBody).not.toContain("Synthetic handoff route-summary-queues");

    expect(report.caseProofHandoffRouteSummaryBoard.summaryLabel).toBe("Synthetic handoff route-summary-boards");
    expect(report.caseProofHandoffRouteSummaryBoard.summaryValue).toBe("Preview only");
    expect(report.caseProofHandoffRouteSummaryBoard.summaryNote).toContain("1 route-summary-board visible");
    expect(report.caseProofHandoffRouteSummaryBoard.summaryNote).toContain("1 open item");
    expect(report.caseProofHandoffRouteSummaryBoard.summaryNote).toContain("2 parked summary-boards");
    expect(report.caseProofHandoffRouteSummaryBoard.summaryNote).toContain("1 outside demo");
    expect(report.caseProofHandoffRouteSummaryBoard.rows.map((row) => row.label)).toEqual([
      "Packet route-summary-board preview",
      "Staff note route-summary-board preview",
      "Delivery route-summary-board preview",
      "Exchange route-summary-board preview",
      "Production route-summary-board preview"
    ]);
    expect(
      report.caseProofHandoffRouteSummaryBoard.rows.find(
        (row) => row.label === "Staff note route-summary-board preview"
      )
    ).toMatchObject({
      value: "Open item",
      statusLabel: "Review route-summary-board"
    });
    expect(
      report.caseProofHandoffRouteSummaryBoard.rows.find(
        (row) => row.label === "Exchange route-summary-board preview"
      )
    ).toMatchObject({
      value: "Parked",
      statusLabel: "Parked route-summary-board"
    });
    expect(report.caseProofHandoffRouteSummaryBoard.safetyNote).toContain("public links");
    expect(report.caseProofHandoffRouteSummaryBoard.safetyNote).toContain("operational routing");
    expect(report.textBody).not.toContain("Synthetic handoff route-summary-boards");

    expect(report.caseProofHandoffRouteSummaryGrid.summaryLabel).toBe("Synthetic handoff route-summary-grids");
    expect(report.caseProofHandoffRouteSummaryGrid.summaryValue).toBe("Preview only");
    expect(report.caseProofHandoffRouteSummaryGrid.summaryNote).toContain("1 route-summary-grid visible");
    expect(report.caseProofHandoffRouteSummaryGrid.summaryNote).toContain("1 open item");
    expect(report.caseProofHandoffRouteSummaryGrid.summaryNote).toContain("2 parked summary-grids");
    expect(report.caseProofHandoffRouteSummaryGrid.summaryNote).toContain("1 outside demo");
    expect(report.caseProofHandoffRouteSummaryGrid.rows.map((row) => row.label)).toEqual([
      "Packet route-summary-grid preview",
      "Staff note route-summary-grid preview",
      "Delivery route-summary-grid preview",
      "Exchange route-summary-grid preview",
      "Production route-summary-grid preview"
    ]);
    expect(
      report.caseProofHandoffRouteSummaryGrid.rows.find(
        (row) => row.label === "Staff note route-summary-grid preview"
      )
    ).toMatchObject({
      value: "Open item",
      statusLabel: "Review route-summary-grid"
    });
    expect(
      report.caseProofHandoffRouteSummaryGrid.rows.find(
        (row) => row.label === "Exchange route-summary-grid preview"
      )
    ).toMatchObject({
      value: "Parked",
      statusLabel: "Parked route-summary-grid"
    });
    expect(report.caseProofHandoffRouteSummaryGrid.safetyNote).toContain("public links");
    expect(report.caseProofHandoffRouteSummaryGrid.safetyNote).toContain("operational routing");
    expect(report.textBody).not.toContain("Synthetic handoff route-summary-grids");

    expect(report.caseProofHandoffRouteSummaryPanel.summaryLabel).toBe("Synthetic handoff route-summary-panels");
    expect(report.caseProofHandoffRouteSummaryPanel.summaryValue).toBe("Preview only");
    expect(report.caseProofHandoffRouteSummaryPanel.summaryNote).toContain("1 route-summary-panel visible");
    expect(report.caseProofHandoffRouteSummaryPanel.summaryNote).toContain("1 open item");
    expect(report.caseProofHandoffRouteSummaryPanel.summaryNote).toContain("2 parked summary-panels");
    expect(report.caseProofHandoffRouteSummaryPanel.summaryNote).toContain("1 outside demo");
    expect(report.caseProofHandoffRouteSummaryPanel.rows.map((row) => row.label)).toEqual([
      "Packet route-summary-panel preview",
      "Staff note route-summary-panel preview",
      "Delivery route-summary-panel preview",
      "Exchange route-summary-panel preview",
      "Production route-summary-panel preview"
    ]);
    expect(
      report.caseProofHandoffRouteSummaryPanel.rows.find(
        (row) => row.label === "Staff note route-summary-panel preview"
      )
    ).toMatchObject({
      value: "Open item",
      statusLabel: "Review route-summary-panel"
    });
    expect(
      report.caseProofHandoffRouteSummaryPanel.rows.find(
        (row) => row.label === "Exchange route-summary-panel preview"
      )
    ).toMatchObject({
      value: "Parked",
      statusLabel: "Parked route-summary-panel"
    });
    expect(report.caseProofHandoffRouteSummaryPanel.safetyNote).toContain("public links");
    expect(report.caseProofHandoffRouteSummaryPanel.safetyNote).toContain("operational routing");
    expect(report.textBody).not.toContain("Synthetic handoff route-summary-panels");

    expect(report.caseProofHandoffRouteSummaryLayout.summaryLabel).toBe("Synthetic handoff route-summary-layouts");
    expect(report.caseProofHandoffRouteSummaryLayout.summaryValue).toBe("Preview only");
    expect(report.caseProofHandoffRouteSummaryLayout.summaryNote).toContain("1 route-summary-layout visible");
    expect(report.caseProofHandoffRouteSummaryLayout.summaryNote).toContain("1 open item");
    expect(report.caseProofHandoffRouteSummaryLayout.summaryNote).toContain("2 parked summary-layouts");
    expect(report.caseProofHandoffRouteSummaryLayout.summaryNote).toContain("1 outside demo");
    expect(report.caseProofHandoffRouteSummaryLayout.rows.map((row) => row.label)).toEqual([
      "Packet route-summary-layout preview",
      "Staff note route-summary-layout preview",
      "Delivery route-summary-layout preview",
      "Exchange route-summary-layout preview",
      "Production route-summary-layout preview"
    ]);
    expect(
      report.caseProofHandoffRouteSummaryLayout.rows.find(
        (row) => row.label === "Staff note route-summary-layout preview"
      )
    ).toMatchObject({
      value: "Open item",
      statusLabel: "Review route-summary-layout"
    });
    expect(
      report.caseProofHandoffRouteSummaryLayout.rows.find(
        (row) => row.label === "Exchange route-summary-layout preview"
      )
    ).toMatchObject({
      value: "Parked",
      statusLabel: "Parked route-summary-layout"
    });
    expect(report.caseProofHandoffRouteSummaryLayout.safetyNote).toContain("public links");
    expect(report.caseProofHandoffRouteSummaryLayout.safetyNote).toContain("operational routing");
    expect(report.textBody).not.toContain("Synthetic handoff route-summary-layouts");

    expect(report.caseProofHandoffRouteSummaryStack.summaryLabel).toBe("Synthetic handoff route-summary-stacks");
    expect(report.caseProofHandoffRouteSummaryStack.summaryValue).toBe("Preview only");
    expect(report.caseProofHandoffRouteSummaryStack.summaryNote).toContain("1 route-summary-stack visible");
    expect(report.caseProofHandoffRouteSummaryStack.summaryNote).toContain("1 open item");
    expect(report.caseProofHandoffRouteSummaryStack.summaryNote).toContain("2 parked summary-stacks");
    expect(report.caseProofHandoffRouteSummaryStack.summaryNote).toContain("1 outside demo");
    expect(report.caseProofHandoffRouteSummaryStack.rows.map((row) => row.label)).toEqual([
      "Packet route-summary-stack preview",
      "Staff note route-summary-stack preview",
      "Delivery route-summary-stack preview",
      "Exchange route-summary-stack preview",
      "Production route-summary-stack preview"
    ]);
    expect(
      report.caseProofHandoffRouteSummaryStack.rows.find(
        (row) => row.label === "Staff note route-summary-stack preview"
      )
    ).toMatchObject({
      value: "Open item",
      statusLabel: "Review route-summary-stack"
    });
    expect(
      report.caseProofHandoffRouteSummaryStack.rows.find(
        (row) => row.label === "Exchange route-summary-stack preview"
      )
    ).toMatchObject({
      value: "Parked",
      statusLabel: "Parked route-summary-stack"
    });
    expect(report.caseProofHandoffRouteSummaryStack.safetyNote).toContain("public links");
    expect(report.caseProofHandoffRouteSummaryStack.safetyNote).toContain("operational routing");
    expect(report.textBody).not.toContain("Synthetic handoff route-summary-stacks");

    expect(report.caseProofHandoffRouteSummaryList.summaryLabel).toBe("Synthetic handoff route-summary-lists");
    expect(report.caseProofHandoffRouteSummaryList.summaryValue).toBe("Preview only");
    expect(report.caseProofHandoffRouteSummaryList.summaryNote).toContain("1 route-summary-list visible");
    expect(report.caseProofHandoffRouteSummaryList.summaryNote).toContain("1 open item");
    expect(report.caseProofHandoffRouteSummaryList.summaryNote).toContain("2 parked summary-lists");
    expect(report.caseProofHandoffRouteSummaryList.summaryNote).toContain("1 outside demo");
    expect(report.caseProofHandoffRouteSummaryList.rows.map((row) => row.label)).toEqual([
      "Packet route-summary-list preview",
      "Staff note route-summary-list preview",
      "Delivery route-summary-list preview",
      "Exchange route-summary-list preview",
      "Production route-summary-list preview"
    ]);
    expect(
      report.caseProofHandoffRouteSummaryList.rows.find(
        (row) => row.label === "Staff note route-summary-list preview"
      )
    ).toMatchObject({
      value: "Open item",
      statusLabel: "Review route-summary-list"
    });
    expect(
      report.caseProofHandoffRouteSummaryList.rows.find(
        (row) => row.label === "Exchange route-summary-list preview"
      )
    ).toMatchObject({
      value: "Parked",
      statusLabel: "Parked route-summary-list"
    });
    expect(report.caseProofHandoffRouteSummaryList.safetyNote).toContain("public links");
    expect(report.caseProofHandoffRouteSummaryList.safetyNote).toContain("operational routing");
    expect(report.textBody).not.toContain("Synthetic handoff route-summary-lists");

    expect(report.caseProofHandoffRouteSummaryTable.summaryLabel).toBe("Synthetic handoff route-summary-tables");
    expect(report.caseProofHandoffRouteSummaryTable.summaryValue).toBe("Preview only");
    expect(report.caseProofHandoffRouteSummaryTable.summaryNote).toContain("1 route-summary-table visible");
    expect(report.caseProofHandoffRouteSummaryTable.summaryNote).toContain("1 open item");
    expect(report.caseProofHandoffRouteSummaryTable.summaryNote).toContain("2 parked summary-tables");
    expect(report.caseProofHandoffRouteSummaryTable.summaryNote).toContain("1 outside demo");
    expect(report.caseProofHandoffRouteSummaryTable.rows.map((row) => row.label)).toEqual([
      "Packet route-summary-table preview",
      "Staff note route-summary-table preview",
      "Delivery route-summary-table preview",
      "Exchange route-summary-table preview",
      "Production route-summary-table preview"
    ]);
    expect(
      report.caseProofHandoffRouteSummaryTable.rows.find(
        (row) => row.label === "Staff note route-summary-table preview"
      )
    ).toMatchObject({
      value: "Open item",
      statusLabel: "Review route-summary-table"
    });
    expect(
      report.caseProofHandoffRouteSummaryTable.rows.find(
        (row) => row.label === "Exchange route-summary-table preview"
      )
    ).toMatchObject({
      value: "Parked",
      statusLabel: "Parked route-summary-table"
    });
    expect(report.caseProofHandoffRouteSummaryTable.safetyNote).toContain("public links");
    expect(report.caseProofHandoffRouteSummaryTable.safetyNote).toContain("operational routing");
    expect(report.textBody).not.toContain("Synthetic handoff route-summary-tables");

    expect(report.caseProofHandoffRouteSummaryRow.summaryLabel).toBe("Synthetic handoff route-summary-rows");
    expect(report.caseProofHandoffRouteSummaryRow.summaryValue).toBe("Preview only");
    expect(report.caseProofHandoffRouteSummaryRow.summaryNote).toContain("1 route-summary-row visible");
    expect(report.caseProofHandoffRouteSummaryRow.summaryNote).toContain("1 open item");
    expect(report.caseProofHandoffRouteSummaryRow.summaryNote).toContain("2 parked summary-rows");
    expect(report.caseProofHandoffRouteSummaryRow.summaryNote).toContain("1 outside demo");
    expect(report.caseProofHandoffRouteSummaryRow.rows.map((row) => row.label)).toEqual([
      "Packet route-summary-row preview",
      "Staff note route-summary-row preview",
      "Delivery route-summary-row preview",
      "Exchange route-summary-row preview",
      "Production route-summary-row preview"
    ]);
    expect(
      report.caseProofHandoffRouteSummaryRow.rows.find(
        (row) => row.label === "Staff note route-summary-row preview"
      )
    ).toMatchObject({
      value: "Open item",
      statusLabel: "Review route-summary-row"
    });
    expect(report.caseProofHandoffRouteSummaryRow.safetyNote).toContain("operational routing");
    expect(report.textBody).not.toContain("Synthetic handoff route-summary-rows");

    expect(report.caseProofHandoffRouteSummaryCell.summaryLabel).toBe("Synthetic handoff route-summary-cells");
    expect(report.caseProofHandoffRouteSummaryCell.summaryValue).toBe("Preview only");
    expect(report.caseProofHandoffRouteSummaryCell.summaryNote).toContain("1 route-summary-cell visible");
    expect(report.caseProofHandoffRouteSummaryCell.summaryNote).toContain("1 open item");
    expect(report.caseProofHandoffRouteSummaryCell.summaryNote).toContain("2 parked summary-cells");
    expect(report.caseProofHandoffRouteSummaryCell.summaryNote).toContain("1 outside demo");
    expect(report.caseProofHandoffRouteSummaryCell.rows.map((row) => row.label)).toEqual([
      "Packet route-summary-cell preview",
      "Staff note route-summary-cell preview",
      "Delivery route-summary-cell preview",
      "Exchange route-summary-cell preview",
      "Production route-summary-cell preview"
    ]);
    expect(
      report.caseProofHandoffRouteSummaryCell.rows.find(
        (row) => row.label === "Staff note route-summary-cell preview"
      )
    ).toMatchObject({
      value: "Open item",
      statusLabel: "Review route-summary-cell"
    });
    expect(report.caseProofHandoffRouteSummaryCell.safetyNote).toContain("operational routing");
    expect(report.textBody).not.toContain("Synthetic handoff route-summary-cells");

    expect(report.caseProofHandoffRouteSummaryField.summaryLabel).toBe("Synthetic handoff route-summary-fields");
    expect(report.caseProofHandoffRouteSummaryField.summaryValue).toBe("Preview only");
    expect(report.caseProofHandoffRouteSummaryField.summaryNote).toContain("1 route-summary-field visible");
    expect(report.caseProofHandoffRouteSummaryField.summaryNote).toContain("1 open item");
    expect(report.caseProofHandoffRouteSummaryField.summaryNote).toContain("2 parked summary-fields");
    expect(report.caseProofHandoffRouteSummaryField.summaryNote).toContain("1 outside demo");
    expect(report.caseProofHandoffRouteSummaryField.rows.map((row) => row.label)).toEqual([
      "Packet route-summary-field preview",
      "Staff note route-summary-field preview",
      "Delivery route-summary-field preview",
      "Exchange route-summary-field preview",
      "Production route-summary-field preview"
    ]);
    expect(
      report.caseProofHandoffRouteSummaryField.rows.find(
        (row) => row.label === "Staff note route-summary-field preview"
      )
    ).toMatchObject({
      value: "Open item",
      statusLabel: "Review route-summary-field"
    });
    expect(report.caseProofHandoffRouteSummaryField.safetyNote).toContain("operational routing");
    expect(report.textBody).not.toContain("Synthetic handoff route-summary-fields");

    expect(report.caseProofHandoffRouteSummaryValue.summaryLabel).toBe("Synthetic handoff route-summary-values");
    expect(report.caseProofHandoffRouteSummaryValue.summaryValue).toBe("Preview only");
    expect(report.caseProofHandoffRouteSummaryValue.summaryNote).toContain("1 route-summary-value visible");
    expect(report.caseProofHandoffRouteSummaryValue.summaryNote).toContain("1 open item");
    expect(report.caseProofHandoffRouteSummaryValue.summaryNote).toContain("2 parked summary-values");
    expect(report.caseProofHandoffRouteSummaryValue.summaryNote).toContain("1 outside demo");
    expect(report.caseProofHandoffRouteSummaryValue.rows.map((row) => row.label)).toEqual([
      "Packet route-summary-value preview",
      "Staff note route-summary-value preview",
      "Delivery route-summary-value preview",
      "Exchange route-summary-value preview",
      "Production route-summary-value preview"
    ]);
    expect(
      report.caseProofHandoffRouteSummaryValue.rows.find(
        (row) => row.label === "Staff note route-summary-value preview"
      )
    ).toMatchObject({
      value: "Open item",
      statusLabel: "Review route-summary-value"
    });
    expect(report.caseProofHandoffRouteSummaryValue.safetyNote).toContain("operational routing");
    expect(report.textBody).not.toContain("Synthetic handoff route-summary-values");

    expect(report.caseProofHandoffRouteSummaryMetric.summaryLabel).toBe("Synthetic handoff route-summary-metrics");
    expect(report.caseProofHandoffRouteSummaryMetric.summaryValue).toBe("Preview only");
    expect(report.caseProofHandoffRouteSummaryMetric.summaryNote).toContain("1 route-summary-metric visible");
    expect(report.caseProofHandoffRouteSummaryMetric.summaryNote).toContain("1 open item");
    expect(report.caseProofHandoffRouteSummaryMetric.summaryNote).toContain("2 parked summary-metrics");
    expect(report.caseProofHandoffRouteSummaryMetric.summaryNote).toContain("1 outside demo");
    expect(report.caseProofHandoffRouteSummaryMetric.rows.map((row) => row.label)).toEqual([
      "Packet route-summary-metric preview",
      "Staff note route-summary-metric preview",
      "Delivery route-summary-metric preview",
      "Exchange route-summary-metric preview",
      "Production route-summary-metric preview"
    ]);
    expect(
      report.caseProofHandoffRouteSummaryMetric.rows.find(
        (row) => row.label === "Staff note route-summary-metric preview"
      )
    ).toMatchObject({
      value: "Open item",
      statusLabel: "Review route-summary-metric"
    });
    expect(report.caseProofHandoffRouteSummaryMetric.safetyNote).toContain("operational routing");
    expect(report.textBody).not.toContain("Synthetic handoff route-summary-metrics");

    expect(report.caseProofHandoffRouteSummaryIndicator.summaryLabel).toBe("Synthetic handoff route-summary-indicators");
    expect(report.caseProofHandoffRouteSummaryIndicator.summaryValue).toBe("Preview only");
    expect(report.caseProofHandoffRouteSummaryIndicator.summaryNote).toContain("1 route-summary-indicator visible");
    expect(report.caseProofHandoffRouteSummaryIndicator.summaryNote).toContain("1 open item");
    expect(report.caseProofHandoffRouteSummaryIndicator.summaryNote).toContain("2 parked summary-indicators");
    expect(report.caseProofHandoffRouteSummaryIndicator.summaryNote).toContain("1 outside demo");
    expect(report.caseProofHandoffRouteSummaryIndicator.rows.map((row) => row.label)).toEqual([
      "Packet route-summary-indicator preview",
      "Staff note route-summary-indicator preview",
      "Delivery route-summary-indicator preview",
      "Exchange route-summary-indicator preview",
      "Production route-summary-indicator preview"
    ]);
    expect(
      report.caseProofHandoffRouteSummaryIndicator.rows.find(
        (row) => row.label === "Staff note route-summary-indicator preview"
      )
    ).toMatchObject({
      value: "Open item",
      statusLabel: "Review route-summary-indicator"
    });
    expect(report.caseProofHandoffRouteSummaryIndicator.safetyNote).toContain("operational routing");
    expect(report.textBody).not.toContain("Synthetic handoff route-summary-indicators");

    expect(report.caseProofHandoffRouteSummarySignal.summaryLabel).toBe("Synthetic handoff route-summary-signals");
    expect(report.caseProofHandoffRouteSummarySignal.summaryValue).toBe("Preview only");
    expect(report.caseProofHandoffRouteSummarySignal.summaryNote).toContain("1 route-summary-signal visible");
    expect(report.caseProofHandoffRouteSummarySignal.summaryNote).toContain("1 open item");
    expect(report.caseProofHandoffRouteSummarySignal.summaryNote).toContain("2 parked summary-signals");
    expect(report.caseProofHandoffRouteSummarySignal.summaryNote).toContain("1 outside demo");
    expect(report.caseProofHandoffRouteSummarySignal.rows.map((row) => row.label)).toEqual([
      "Packet route-summary-signal preview",
      "Staff note route-summary-signal preview",
      "Delivery route-summary-signal preview",
      "Exchange route-summary-signal preview",
      "Production route-summary-signal preview"
    ]);
    expect(
      report.caseProofHandoffRouteSummarySignal.rows.find(
        (row) => row.label === "Staff note route-summary-signal preview"
      )
    ).toMatchObject({
      value: "Open item",
      statusLabel: "Review route-summary-signal"
    });
    expect(report.caseProofHandoffRouteSummarySignal.safetyNote).toContain("operational routing");
    expect(report.textBody).not.toContain("Synthetic handoff route-summary-signals");

    expect(report.caseProofHandoffRouteSummaryMarker.summaryLabel).toBe("Synthetic handoff route-summary-markers");
    expect(report.caseProofHandoffRouteSummaryMarker.summaryValue).toBe("Preview only");
    expect(report.caseProofHandoffRouteSummaryMarker.summaryNote).toContain("1 route-summary-marker visible");
    expect(report.caseProofHandoffRouteSummaryMarker.summaryNote).toContain("1 open item");
    expect(report.caseProofHandoffRouteSummaryMarker.summaryNote).toContain("2 parked summary-markers");
    expect(report.caseProofHandoffRouteSummaryMarker.summaryNote).toContain("1 outside demo");
    expect(report.caseProofHandoffRouteSummaryMarker.rows.map((row) => row.label)).toEqual([
      "Packet route-summary-marker preview",
      "Staff note route-summary-marker preview",
      "Delivery route-summary-marker preview",
      "Exchange route-summary-marker preview",
      "Production route-summary-marker preview"
    ]);
    expect(
      report.caseProofHandoffRouteSummaryMarker.rows.find(
        (row) => row.label === "Staff note route-summary-marker preview"
      )
    ).toMatchObject({
      value: "Open item",
      statusLabel: "Review route-summary-marker"
    });
    expect(report.caseProofHandoffRouteSummaryMarker.safetyNote).toContain("operational routing");
    expect(report.textBody).not.toContain("Synthetic handoff route-summary-markers");

    expect(report.caseProofHandoffRouteSummaryBadge.summaryLabel).toBe("Synthetic handoff route-summary-badges");
    expect(report.caseProofHandoffRouteSummaryBadge.summaryValue).toBe("Preview only");
    expect(report.caseProofHandoffRouteSummaryBadge.summaryNote).toContain("1 route-summary-badge visible");
    expect(report.caseProofHandoffRouteSummaryBadge.summaryNote).toContain("1 open item");
    expect(report.caseProofHandoffRouteSummaryBadge.summaryNote).toContain("2 parked summary-badges");
    expect(report.caseProofHandoffRouteSummaryBadge.summaryNote).toContain("1 outside demo");
    expect(report.caseProofHandoffRouteSummaryBadge.rows.map((row) => row.label)).toEqual([
      "Packet route-summary-badge preview",
      "Staff note route-summary-badge preview",
      "Delivery route-summary-badge preview",
      "Exchange route-summary-badge preview",
      "Production route-summary-badge preview"
    ]);
    expect(
      report.caseProofHandoffRouteSummaryBadge.rows.find(
        (row) => row.label === "Staff note route-summary-badge preview"
      )
    ).toMatchObject({
      value: "Open item",
      statusLabel: "Review route-summary-badge"
    });
    expect(report.caseProofHandoffRouteSummaryBadge.safetyNote).toContain("operational routing");
    expect(report.textBody).not.toContain("Synthetic handoff route-summary-badges");

    expect(report.caseProofHandoffRouteSummaryChip.summaryLabel).toBe("Synthetic handoff route-summary-chips");
    expect(report.caseProofHandoffRouteSummaryChip.summaryValue).toBe("Preview only");
    expect(report.caseProofHandoffRouteSummaryChip.summaryNote).toContain("1 route-summary-chip visible");
    expect(report.caseProofHandoffRouteSummaryChip.summaryNote).toContain("1 open item");
    expect(report.caseProofHandoffRouteSummaryChip.summaryNote).toContain("2 parked summary-chips");
    expect(report.caseProofHandoffRouteSummaryChip.summaryNote).toContain("1 outside demo");
    expect(report.caseProofHandoffRouteSummaryChip.rows.map((row) => row.label)).toEqual([
      "Packet route-summary-chip preview",
      "Staff note route-summary-chip preview",
      "Delivery route-summary-chip preview",
      "Exchange route-summary-chip preview",
      "Production route-summary-chip preview"
    ]);
    expect(
      report.caseProofHandoffRouteSummaryChip.rows.find(
        (row) => row.label === "Staff note route-summary-chip preview"
      )
    ).toMatchObject({
      value: "Open item",
      statusLabel: "Review route-summary-chip"
    });
    expect(report.caseProofHandoffRouteSummaryChip.safetyNote).toContain("operational routing");
    expect(report.textBody).not.toContain("Synthetic handoff route-summary-chips");

    expect(report.caseProofHandoffRouteSummaryToken.summaryLabel).toBe("Synthetic handoff route-summary-tokens");
    expect(report.caseProofHandoffRouteSummaryToken.summaryValue).toBe("Preview only");
    expect(report.caseProofHandoffRouteSummaryToken.summaryNote).toContain("1 route-summary-token visible");
    expect(report.caseProofHandoffRouteSummaryToken.summaryNote).toContain("1 open item");
    expect(report.caseProofHandoffRouteSummaryToken.summaryNote).toContain("2 parked summary-tokens");
    expect(report.caseProofHandoffRouteSummaryToken.summaryNote).toContain("1 outside demo");
    expect(report.caseProofHandoffRouteSummaryToken.rows.map((row) => row.label)).toEqual([
      "Packet route-summary-token preview",
      "Staff note route-summary-token preview",
      "Delivery route-summary-token preview",
      "Exchange route-summary-token preview",
      "Production route-summary-token preview"
    ]);
    expect(
      report.caseProofHandoffRouteSummaryToken.rows.find(
        (row) => row.label === "Staff note route-summary-token preview"
      )
    ).toMatchObject({
      value: "Open item",
      statusLabel: "Review route-summary-token"
    });
    expect(report.caseProofHandoffRouteSummaryToken.safetyNote).toContain("operational routing");
    expect(report.textBody).not.toContain("Synthetic handoff route-summary-tokens");

    expect(report.caseProofHandoffRouteSummaryTag.summaryLabel).toBe("Synthetic handoff route-summary-tags");
    expect(report.caseProofHandoffRouteSummaryTag.summaryValue).toBe("Preview only");
    expect(report.caseProofHandoffRouteSummaryTag.summaryNote).toContain("1 route-summary-tag visible");
    expect(report.caseProofHandoffRouteSummaryTag.summaryNote).toContain("1 open item");
    expect(report.caseProofHandoffRouteSummaryTag.summaryNote).toContain("2 parked summary-tags");
    expect(report.caseProofHandoffRouteSummaryTag.summaryNote).toContain("1 outside demo");
    expect(report.caseProofHandoffRouteSummaryTag.rows.map((row) => row.label)).toEqual([
      "Packet route-summary-tag preview",
      "Staff note route-summary-tag preview",
      "Delivery route-summary-tag preview",
      "Exchange route-summary-tag preview",
      "Production route-summary-tag preview"
    ]);
    expect(
      report.caseProofHandoffRouteSummaryTag.rows.find(
        (row) => row.label === "Staff note route-summary-tag preview"
      )
    ).toMatchObject({
      value: "Open item",
      statusLabel: "Review route-summary-tag"
    });
    expect(report.caseProofHandoffRouteSummaryTag.safetyNote).toContain("operational routing");
    expect(report.textBody).not.toContain("Synthetic handoff route-summary-tags");

    expect(report.caseProofHandoffRouteSummaryLabel.summaryLabel).toBe("Synthetic handoff route-summary-labels");
    expect(report.caseProofHandoffRouteSummaryLabel.summaryValue).toBe("Preview only");
    expect(report.caseProofHandoffRouteSummaryLabel.summaryNote).toContain("1 route-summary-label visible");
    expect(report.caseProofHandoffRouteSummaryLabel.summaryNote).toContain("1 open item");
    expect(report.caseProofHandoffRouteSummaryLabel.summaryNote).toContain("2 parked summary-labels");
    expect(report.caseProofHandoffRouteSummaryLabel.summaryNote).toContain("1 outside demo");
    expect(report.caseProofHandoffRouteSummaryLabel.rows.map((row) => row.label)).toEqual([
      "Packet route-summary-label preview",
      "Staff note route-summary-label preview",
      "Delivery route-summary-label preview",
      "Exchange route-summary-label preview",
      "Production route-summary-label preview"
    ]);
    expect(
      report.caseProofHandoffRouteSummaryLabel.rows.find(
        (row) => row.label === "Staff note route-summary-label preview"
      )
    ).toMatchObject({
      value: "Open item",
      statusLabel: "Review route-summary-label"
    });
    expect(report.caseProofHandoffRouteSummaryLabel.safetyNote).toContain("operational routing");
    expect(report.textBody).not.toContain("Synthetic handoff route-summary-labels");

    expect(report.caseProofHandoffRouteSummaryPill.summaryLabel).toBe("Synthetic handoff route-summary-pills");
    expect(report.caseProofHandoffRouteSummaryPill.summaryValue).toBe("Preview only");
    expect(report.caseProofHandoffRouteSummaryPill.summaryNote).toContain("1 route-summary-pill visible");
    expect(report.caseProofHandoffRouteSummaryPill.summaryNote).toContain("1 open item");
    expect(report.caseProofHandoffRouteSummaryPill.summaryNote).toContain("2 parked summary-pills");
    expect(report.caseProofHandoffRouteSummaryPill.summaryNote).toContain("1 outside demo");
    expect(report.caseProofHandoffRouteSummaryPill.rows.map((row) => row.label)).toEqual([
      "Packet route-summary-pill preview",
      "Staff note route-summary-pill preview",
      "Delivery route-summary-pill preview",
      "Exchange route-summary-pill preview",
      "Production route-summary-pill preview"
    ]);
    expect(
      report.caseProofHandoffRouteSummaryPill.rows.find(
        (row) => row.label === "Staff note route-summary-pill preview"
      )
    ).toMatchObject({
      value: "Open item",
      statusLabel: "Review route-summary-pill"
    });
    expect(report.caseProofHandoffRouteSummaryPill.safetyNote).toContain("operational routing");
    expect(report.textBody).not.toContain("Synthetic handoff route-summary-pills");

    expect(report.labSummary[1]).toMatchObject({
      label: "Overdue Lab Work",
      value: "1",
      note: "Snapshot count; no row-level web history yet"
    });
    expect(report.actions.join(" ")).toContain("quality-review");
    expect(report.textBody).toContain("Lab metrics: latest iPhone dashboard snapshot");
    expect(report.textBody).toContain("Provider Workload");
  });
});
