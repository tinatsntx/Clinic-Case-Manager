import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

function readRepoFile(path: string): string {
  return readFileSync(resolve(process.cwd(), "..", path), "utf8");
}

describe("executive reporting parity docs", () => {
  it("maps native executive reporting to current web/backend gaps", () => {
    const map = readRepoFile("docs/executive-reporting-parity-map.md");
    const status = readRepoFile("docs/vision-goal-loop-status.md");
    const overview = readRepoFile("docs/web-sync/README.md");

    for (const requiredMetric of [
      "completion rate",
      "open backlog",
      "overdue work",
      "on-time return performance",
      "workflow mix",
      "quality-review load",
      "recommended actions"
    ]) {
      expect(map).toContain(requiredMetric);
    }

    expect(map).toContain("ExecutiveReportPDFService.swift");
    expect(map).toContain("DailySummaryView.swift");
    expect(map).toContain("ExecutiveReportDeliverySettingsService.swift");
    expect(map).toContain("DashboardPage.tsx");
    expect(map).toContain("ReportsPage.tsx");
    expect(map).toContain("DataStatusPanel.tsx");
    expect(map).toContain("006_iphone_dashboard_snapshot.sql");
    expect(map).toContain("ExecutiveReportPage.tsx");
    expect(map).toContain("executiveReportMetrics.ts");
    expect(map).toContain("lab-owner readiness");
    expect(map).toContain("remake/rework readiness");
    expect(map).toContain("office readiness");
    expect(map).toContain("next setup actions");
    expect(map).toContain("handoff boundary");
    expect(map).toContain("handoff guardrails");
    expect(map).toContain("handoff blockers");
    expect(map).toContain("handoff dependencies");
    expect(map).toContain("handoff review-state");
    expect(map).toContain("handoff exceptions");
    expect(map).toContain("handoff completion");
    expect(map).toContain("handoff outcome");
    expect(map).toContain("handoff readiness-to-route");
    expect(map).toContain("handoff route-blockers");
    expect(map).toContain("handoff route-choices");
    expect(map).toContain("handoff route-reviews");
    expect(map).toContain("handoff route-confirmations");
    expect(map).toContain("handoff route-readiness reviews");
    expect(map).toContain("handoff route preflights");
    expect(map).toContain("handoff route final checks");
    expect(map).toContain("handoff route-summary-cards");
    expect(map).toContain("handoff route-summary-details");
    expect(map).toContain("handoff route-summary-notes");
    expect(map).toContain("handoff route-summary-statuses");
    expect(map).toContain("handoff route-summary-verdicts");
    expect(map).toContain("handoff route-summary-decisions");
    expect(map).toContain("handoff route-summary-staff-reviews");
    expect(map).toContain("handoff route-summary-follow-ups");
    expect(map).toContain("handoff route-summary-watchlists");
    expect(map).toContain("handoff route-summary-attentions");
    expect(map).toContain("handoff route-summary-escalations");
    expect(map).toContain("handoff route-summary-resolutions");
    expect(map).toContain("handoff route-summary-closures");
    expect(map).toContain("handoff route-summary-recaps");
    expect(map).toContain("handoff route-summary-readouts");
    expect(map).toContain("handoff route-summary-briefs");
    expect(map).toContain("handoff route-summary-digests");
    expect(map).toContain("handoff route-summary-snapshots");
    expect(map).toContain("handoff route-summary-overviews");
    expect(map).toContain("handoff route-summary-states");
    expect(map).toContain("handoff route-summary-queues");
    expect(map).toContain("handoff route-summary-boards");
    expect(map).toContain("handoff route-summary-grids");
    expect(map).toContain("handoff route-summary-panels");
    expect(map).toContain("handoff route-summary-layouts");
    expect(map).toContain("handoff route-summary-stacks");
    expect(map).toContain("handoff route-summary-lists");
    expect(map).toContain("handoff route-summary-tables");
    expect(map).toContain("handoff route-summary-rows");
    expect(map).toContain("handoff route-summary-columns");
    expect(map).toContain("handoff route-summary-cells");
    expect(map).toContain("handoff route-summary-fields");
    expect(map).toContain("handoff route-summary-values");
    expect(map).toContain("handoff route-summary-metrics");
    expect(map).toContain("handoff route-summary-indicators");
    expect(map).toContain("handoff route-summary-signals");
    expect(map).toContain("handoff route-summary-markers");
    expect(map).toContain("handoff route-summary-badges");
    expect(map).toContain("handoff route-summary-chips");
    expect(map).toContain("handoff route-summary-tokens");
    expect(map).toContain("handoff route-summary-tags");
    expect(map).toContain("handoff route-summary-labels");
    expect(map).toContain("handoff route-summary-pills");
    expect(map).toContain("stay out of copy/download text");

    expect(map).toContain("read-only Executive Report route with period metrics");
    expect(map).toContain("GET /v1/reports/executive");
    expect(map).toContain("EXECUTIVE_REPORT_API_ENABLED");
    expect(map).toContain("report-run history and metric history are still missing");
    expect(map).toContain("Physical phone-browser executive report proof is not recorded.");
    expect(map).toContain("Web executive PDF parity is not complete.");
    expect(map).toContain("Web executive email/delivery parity is not complete.");

    expect(map).toContain("Every web executive metric must label whether it comes from synced CDL rows");
    expect(map).toContain("without backend writes or email sends");

    expect(status).toContain("docs/executive-reporting-parity-map.md");
    expect(status).toContain("read-only Executive Report route");
    expect(overview).toContain("../executive-reporting-parity-map.md");
  });
});
