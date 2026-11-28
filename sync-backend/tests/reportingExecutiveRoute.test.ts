import { describe, expect, it } from "vitest";
import { buildApp } from "../src/app";
import { loadConfig, testConfig } from "../src/config";
import { MemoryCaseStore } from "../src/db/memoryStore";
import type { CDLCaseSyncEnvelope } from "../src/types";

const viewerHeaders = {
  "x-dev-user": "synthetic-viewer",
  "x-dev-role": "viewer"
};

const operatorHeaders = {
  "x-dev-user": "synthetic-operator",
  "x-dev-role": "operator"
};

const adminHeaders = {
  "x-dev-user": "synthetic-admin",
  "x-dev-role": "admin"
};

function syntheticCase(): CDLCaseSyncEnvelope {
  const id = "00000000-0000-0000-0000-000000009101";
  return {
    contractVersion: 1,
    recordType: "cdlCaseLog",
    record: {
      id,
      caseDate: "2026-05-20T14:00:00.000Z",
      direction: "Outgoing",
      status: "at-CDL",
      providerName: "Synthetic Provider",
      patientIdentifier: "SYNTHETIC, S9101",
      caseType: "Crown",
      priority: "routine",
      labName: "CDL",
      doctorCaseId: "SYN-9101",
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
      needsReview: false
    },
    sync: {
      stableId: id,
      syncVersion: 1,
      createdAt: "2026-05-20T14:05:00.000Z",
      updatedAt: "2026-05-20T14:05:00.000Z",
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

async function appWithCase(overrides = {}) {
  const store = new MemoryCaseStore();
  await store.saveCase(syntheticCase());
  return buildApp({ config: testConfig(overrides), store });
}

describe("executive report API route", () => {
  it("loads the flag as disabled by default", () => {
    expect(loadConfig({}).executiveReportApiEnabled).toBe(false);
    expect(loadConfig({ EXECUTIVE_REPORT_API_ENABLED: "true" }).executiveReportApiEnabled).toBe(true);
  });

  it("returns 404 for everyone while disabled", async () => {
    const app = await appWithCase();
    for (const headers of [viewerHeaders, adminHeaders, {}]) {
      const response = await app.inject({ method: "GET", url: "/v1/reports/executive", headers });
      expect(response.statusCode).toBe(404);
      expect(response.json()).toEqual({ error: "not_found" });
    }
  });

  it("requires the admin role when enabled", async () => {
    const app = await appWithCase({ executiveReportApiEnabled: true });
    for (const headers of [viewerHeaders, operatorHeaders]) {
      const response = await app.inject({ method: "GET", url: "/v1/reports/executive", headers });
      expect(response.statusCode).toBe(403);
    }
  });

  it("returns a metadata-only report for admins when enabled", async () => {
    const app = await appWithCase({ executiveReportApiEnabled: true });
    const response = await app.inject({
      method: "GET",
      url: "/v1/reports/executive?period=month&asOf=2026-05-25",
      headers: adminHeaders
    });

    expect(response.statusCode).toBe(200);
    const { report } = response.json();
    expect(report.periodLabel).toBe("Month ending May 25, 2026");
    expect(report.metrics.find((metric: { label: string }) => metric.label === "Created")?.value).toBe("1");
    expect(report.metrics.find((metric: { label: string }) => metric.label === "In-House Lab")?.value).toBe("--");
    expect(report.textBody).toContain("CCM Executive Report");
    expect(report.providerWorkload[0]?.providerName).toBe("Synthetic Provider");
    // Metadata-only: the response never carries patient identifiers.
    expect(response.body).not.toContain("SYNTHETIC, S9101");
  });

  it("defaults the period and as-of date when omitted", async () => {
    const app = await appWithCase({ executiveReportApiEnabled: true });
    const response = await app.inject({ method: "GET", url: "/v1/reports/executive", headers: adminHeaders });

    expect(response.statusCode).toBe(200);
    expect(response.json().report.period).toBe("week");
  });

  it.each([
    { enabled: false, stored: true, overdue: "0" },
    { enabled: true, stored: false, overdue: "0" },
    { enabled: true, stored: true, overdue: "1" }
  ])("returns $overdue overdue with clinic settings enabled=$enabled and stored=$stored", async ({ enabled, stored, overdue }) => {
    const store = new MemoryCaseStore();
    const row = syntheticCase();
    row.record.caseType = "Night Guard";
    await store.saveCase(row);
    if (stored) {
      await store.saveClinicSettings({
        section: "turnaround_rules",
        value: { defaultWorkdays: 11, caseTypeOverrides: { nightguard: 2 } }
      }, 0, { id: "synthetic-admin", role: "admin" });
    }
    const app = buildApp({ config: testConfig({ executiveReportApiEnabled: true, clinicSettingsSyncEnabled: enabled }), store });
    try {
      const response = await app.inject({ url: "/v1/reports/executive?asOf=2026-05-26", headers: adminHeaders });
      expect(response.statusCode).toBe(200);
      expect(response.json().report.metrics).toContainEqual(expect.objectContaining({ label: "Overdue Work", value: overdue }));
    } finally {
      await app.close();
    }
  });

  it("rejects malformed queries", async () => {
    const app = await appWithCase({ executiveReportApiEnabled: true });
    for (const url of [
      "/v1/reports/executive?period=decade",
      "/v1/reports/executive?asOf=05-25-2026",
      "/v1/reports/executive?period=week&unexpected=1"
    ]) {
      const response = await app.inject({ method: "GET", url, headers: adminHeaders });
      expect(response.statusCode).toBe(400);
      expect(response.json()).toEqual({ error: "invalid_query" });
    }
  });
});
