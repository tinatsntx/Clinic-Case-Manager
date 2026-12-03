import { gunzipSync, brotliDecompressSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { buildApp } from "../src/app";
import { loadConfig } from "../src/config";
import { MemoryCaseStore } from "../src/db/memoryStore";
import { clinicDayKey } from "../src/reporting/businessDays";
import { buildExecutiveReport } from "../src/reporting/executiveReport";
import { IPhoneBackupImportService } from "../src/services/iphoneBackupImportService";
import type { CDLCaseSyncEnvelope } from "../src/types";

function makeCase(id: string, overrides: Partial<CDLCaseSyncEnvelope["record"]> = {}): CDLCaseSyncEnvelope {
  const now = "2026-11-15T12:00:00.000Z";
  return {
    contractVersion: 1,
    record: {
      id,
      caseDate: "2026-11-01T12:00:00.000Z",
      direction: "Outgoing",
      status: "completed",
      providerName: "Dr. Sample Alpha",
      patientIdentifier: "SYNTHETIC, S1234",
      caseType: "Crown",
      priority: "routine",
      labName: "CDL",
      doctorCaseId: "CN10001",
      digitalCase: true,
      deliveryMode: "shipping",
      product: "Zirconia Crown",
      tooth: "14",
      shade: "A2",
      shipDate: null,
      estimatedArrivalAtCdl: null,
      requestedReturnDate: "2026-11-10",
      nextWalkoverDate: null,
      sentToCdlAt: "2026-11-02T12:00:00.000Z",
      receivedFromCdlAt: "2026-11-09T12:00:00.000Z",
      completedAt: "2026-11-09T12:00:00.000Z",
      notes: null,
      handoffBatchCode: null,
      handoffDeliveredAt: null,
      handoffDeliveredTo: null,
      handoffBoxCount: null,
      handoffNote: null,
      cdlLastStatusRequestSentAt: null,
      cdlFollowUpResponseSummary: null,
      cdlPromisedReturnDate: null,
      cdlFollowUpAfterDate: null,
      cdlFollowUpRecordedAt: null,
      cdlPartialReturnRecords: null,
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

describe("Backend performance optimizations", () => {
  it("caches clinicDayKey formatters across time zones with identical output", () => {
    const instant = new Date("2026-11-15T04:30:00.000Z");
    expect(clinicDayKey(instant, "America/Chicago")).toBe("2026-11-14");
    expect(clinicDayKey(instant, "UTC")).toBe("2026-11-15");
    expect(clinicDayKey(instant, "America/Chicago")).toBe("2026-11-14");
  });

  it("partitions executive report on-time and late samples in a single pass", () => {
    const onTime = makeCase("11111111-1111-4111-8111-111111111111", {
      requestedReturnDate: "2026-11-10",
      receivedFromCdlAt: "2026-11-09T18:00:00.000Z",
      completedAt: "2026-11-09T18:00:00.000Z"
    });
    const late = makeCase("22222222-2222-4222-8222-222222222222", {
      requestedReturnDate: "2026-11-05",
      receivedFromCdlAt: "2026-11-12T18:00:00.000Z",
      completedAt: "2026-11-12T18:00:00.000Z"
    });
    const report = buildExecutiveReport([onTime, late], null, undefined, {
      period: "month",
      asOfDate: "2026-11-15"
    });
    const onTimeMetric = report.metrics.find((metric) => metric.label === "On-Time Returns");
    expect(onTimeMetric?.value).toBe("50%");
    expect(onTimeMetric?.note).toBe("1 on time, 1 late");
  });

  it("prefetches cases in one batch during iPhone backup dry-run when getCasesByIds is available", async () => {
    const store = new MemoryCaseStore();
    let singleGetCalls = 0;
    let batchGetCalls = 0;
    const originalGet = store.getCase.bind(store);
    const originalBatch = store.getCasesByIds.bind(store);
    store.getCase = async (id: string) => {
      singleGetCalls += 1;
      return originalGet(id);
    };
    store.getCasesByIds = async (ids: string[]) => {
      batchGetCalls += 1;
      return originalBatch(ids);
    };

    const service = new IPhoneBackupImportService(store);
    const summary = await service.dryRun({
      schemaVersion: 5,
      exportedAt: "2026-11-15T12:00:00.000Z",
      cdlCases: [
        {
          id: "33333333-3333-4333-8333-333333333333",
          date: "2026-11-01T12:00:00Z",
          createdAt: "2026-11-01T12:00:00Z",
          updatedAt: "2026-11-15T12:00:00Z",
          direction: "Outgoing",
          status: "at-CDL",
          provider: "Dr. Sample Alpha",
          patientId: "SYNTHETIC, S1234",
          caseType: "Crown",
          priority: "routine",
          labName: "CDL",
          caseKey: "2026-11-01 | synthetic, s1234 | dr. sample alpha | crown",
          label: "Sample 1"
        },
        {
          id: "44444444-4444-4444-8444-444444444444",
          date: "2026-11-02T12:00:00Z",
          createdAt: "2026-11-02T12:00:00Z",
          updatedAt: "2026-11-15T12:00:00Z",
          direction: "Outgoing",
          status: "at-CDL",
          provider: "Dr. Sample Beta",
          patientId: "SYNTHETIC, S5678",
          caseType: "Bridge",
          priority: "routine",
          labName: "CDL",
          caseKey: "2026-11-02 | synthetic, s5678 | dr. sample beta | bridge",
          label: "Sample 2"
        }
      ]
    });

    expect(summary.newCases).toBe(2);
    expect(batchGetCalls).toBe(1);
    expect(singleGetCalls).toBe(0);
  });

  it("supports If-None-Match 304 on clinic settings section and compresses large JSON responses", async () => {
    const store = new MemoryCaseStore();
    for (let i = 0; i < 10; i += 1) {
      const hex = String(i).padStart(12, "0");
      await store.saveCase(makeCase(`55555555-5555-4555-8555-${hex}`));
    }
    const config = loadConfig({
      NODE_ENV: "test",
      AUTH_MODE: "token",
      DEV_AUTH_ENABLED: "true",
      CLINIC_SETTINGS_SYNC_ENABLED: "true",
      CORS_ORIGINS: "http://localhost:5173"
    });
    const app = buildApp({ config, store });
    await app.ready();

    try {
      const first = await app.inject({
        method: "GET",
        url: "/v1/settings/clinic/labs",
        headers: { "x-dev-user": "admin-1", "x-dev-role": "admin" }
      });
      expect(first.statusCode).toBe(200);
      const etag = first.headers.etag;
      expect(typeof etag).toBe("string");

      const cached = await app.inject({
        method: "GET",
        url: "/v1/settings/clinic/labs",
        headers: { "x-dev-user": "admin-1", "x-dev-role": "admin", "if-none-match": String(etag) }
      });
      expect(cached.statusCode).toBe(304);
      expect(cached.headers.etag).toBe(etag);
      expect(cached.headers["cache-control"]).toBe(first.headers["cache-control"]);
      expect(cached.headers["cache-control"]).toBe("private, no-cache");
      expect(cached.body).toBe("");

      const identity = await app.inject({
        url: "/v1/cdl-cases",
        headers: { "x-dev-user": "admin-1", "x-dev-role": "admin", "accept-encoding": "identity" }
      });
      expect(identity.statusCode).toBe(200);
      expect(identity.headers["content-encoding"]).toBeUndefined();
      expect(String(identity.headers.vary).toLowerCase()).toContain("accept-encoding");

      const gzipRes = await app.inject({
        method: "GET",
        url: "/v1/cdl-cases",
        headers: {
          "x-dev-user": "admin-1",
          "x-dev-role": "admin",
          "accept-encoding": "br;q=0.1, gzip;q=0.9"
        }
      });
      expect(gzipRes.statusCode).toBe(200);
      expect(gzipRes.headers["content-encoding"]).toBe("gzip");
      expect(String(gzipRes.headers.vary).toLowerCase()).toContain("accept-encoding");
      const unzipped = JSON.parse(gunzipSync(gzipRes.rawPayload).toString("utf8"));
      expect(unzipped.data).toHaveLength(10);

      const brRes = await app.inject({
        method: "GET",
        url: "/v1/cdl-cases",
        headers: {
          "x-dev-user": "admin-1",
          "x-dev-role": "admin",
          "accept-encoding": "br, gzip"
        }
      });
      expect(brRes.statusCode).toBe(200);
      expect(brRes.headers["content-encoding"]).toBe("br");
      const unbrotli = JSON.parse(brotliDecompressSync(brRes.rawPayload).toString("utf8"));
      expect(unbrotli.data).toHaveLength(10);
    } finally {
      await app.close();
    }
  });
});
