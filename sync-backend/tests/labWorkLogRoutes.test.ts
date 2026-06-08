import { describe, expect, it } from "vitest";
import { buildApp } from "../src/app";
import { loadConfig, testConfig } from "../src/config";
import { MemoryCaseStore } from "../src/db/memoryStore";

const operatorHeaders = {
  "x-dev-user": "synthetic-operator",
  "x-dev-role": "operator"
};

const adminHeaders = {
  "x-dev-user": "synthetic-admin",
  "x-dev-role": "admin"
};

const labRoutes = [
  "/v1/sync/lab-work-logs/pull",
  "/v1/sync/lab-work-logs/push",
  "/v1/imports/lab-work-logs/dry-run",
  "/v1/imports/lab-work-logs/commit",
  "/v1/imports/lab-work-logs/sessions"
];

function appWithConfig(overrides = {}) {
  return buildApp({
    config: testConfig(overrides),
    store: new MemoryCaseStore()
  });
}

function labPayload() {
  return {
    labWorkLogs: [
      {
        recordType: "labWorkLog",
        record: {
          doctorName: "Synthetic Lab Doctor",
          patientDisplayKey: "SYNTHETIC, S9001",
          instructionNote: "Synthetic lab note must not be parsed"
        }
      }
    ]
  };
}

describe("LabWorkLog disabled runtime route stubs", () => {
  it("loads lab work log flags as disabled by default with bounded defaults", () => {
    const config = loadConfig({});

    expect(config.labWorkLogSyncEnabled).toBe(false);
    expect(config.labWorkLogImportEnabled).toBe(false);
    expect(config.labWorkLogImportSessionEnabled).toBe(false);
    expect(config.labWorkLogSyncMaxBatch).toBe(100);
    expect(config.labWorkLogSyncMaxBytes).toBe(1_048_576);
    expect(config.labWorkLogImportMaxBytes).toBe(5_242_880);
  });

  it("parses explicit lab work log flag and limit environment values", () => {
    const config = loadConfig({
      LAB_WORKLOG_SYNC_ENABLED: "true",
      LAB_WORKLOG_IMPORT_ENABLED: "true",
      LAB_WORKLOG_IMPORT_SESSION_ENABLED: "true",
      LAB_WORKLOG_SYNC_MAX_BATCH: "25",
      LAB_WORKLOG_SYNC_MAX_BYTES: "4096",
      LAB_WORKLOG_IMPORT_MAX_BYTES: "8192"
    });

    expect(config.labWorkLogSyncEnabled).toBe(true);
    expect(config.labWorkLogImportEnabled).toBe(true);
    expect(config.labWorkLogImportSessionEnabled).toBe(true);
    expect(config.labWorkLogSyncMaxBatch).toBe(25);
    expect(config.labWorkLogSyncMaxBytes).toBe(4096);
    expect(config.labWorkLogImportMaxBytes).toBe(8192);
  });

  it("keeps lab sync and import routes disabled by default without echoing payload values", async () => {
    const app = appWithConfig();

    for (const route of labRoutes) {
      const response = await app.inject({
        method: "POST",
        url: route,
        headers: route.includes("/imports/") ? adminHeaders : operatorHeaders,
        payload: labPayload()
      });

      expect(response.statusCode).toBe(404);
      expect(response.json()).toEqual({ error: "not_found" });
      expect(response.body).not.toContain("SYNTHETIC, S9001");
      expect(response.body).not.toContain("Synthetic Lab Doctor");
      expect(response.body).not.toContain("Synthetic lab note");
    }

    await app.close();
  });

  it("does not enable lab route behavior when future flags are manually toggled", async () => {
    const app = appWithConfig({
      labWorkLogSyncEnabled: true,
      labWorkLogImportEnabled: true,
      labWorkLogImportSessionEnabled: true
    });

    for (const route of labRoutes) {
      const response = await app.inject({
        method: "POST",
        url: route,
        headers: route.includes("/imports/") ? adminHeaders : operatorHeaders,
        payload: labPayload()
      });

      expect(response.statusCode).toBe(404);
      expect(response.json()).toEqual({ error: "not_found" });
    }

    await app.close();
  });

  it("returns disabled 404 before parsing malformed or oversized lab payloads", async () => {
    const app = appWithConfig({ maxBodyBytes: 32 });

    const malformed = await app.inject({
      method: "POST",
      url: "/v1/imports/lab-work-logs/dry-run",
      headers: { ...adminHeaders, "content-type": "application/json" },
      payload: "{"
    });

    expect(malformed.statusCode).toBe(404);
    expect(malformed.json()).toEqual({ error: "not_found" });

    const oversized = await app.inject({
      method: "POST",
      url: "/v1/sync/lab-work-logs/push",
      headers: { ...operatorHeaders, "content-type": "application/json" },
      payload: JSON.stringify({ labWorkLogs: "x".repeat(2048) })
    });

    expect(oversized.statusCode).toBe(404);
    expect(oversized.json()).toEqual({ error: "not_found" });
    expect(oversized.body).not.toContain("request_failed");

    await app.close();
  });
});
