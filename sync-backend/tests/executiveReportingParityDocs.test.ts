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

    expect(map).toContain("does not yet have a dedicated executive report route");
    expect(map).toContain("no `/v1/reports`, `/v1/executive-report`, report-run history, or metric history");
    expect(map).toContain("Physical phone-browser executive report proof is not recorded.");
    expect(map).toContain("Web executive PDF parity is not complete.");
    expect(map).toContain("Web executive email/delivery parity is not complete.");

    expect(map).toContain("Every web executive metric must label whether it comes from synced CDL rows");
    expect(map).toContain("read-only web executive report surface without backend writes or email sends");

    expect(status).toContain("docs/executive-reporting-parity-map.md");
    expect(status).toContain("read-only web executive report");
    expect(overview).toContain("../executive-reporting-parity-map.md");
  });
});
