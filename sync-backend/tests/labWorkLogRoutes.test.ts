import { describe, expect, it } from "vitest";
import { buildApp } from "../src/app";
import { loadConfig, testConfig } from "../src/config";
import { MemoryCaseStore } from "../src/db/memoryStore";
import type { LabWorkLogEnvelope } from "../src/validation/labWorkLog";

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

const labRoutes = [
  "/v1/sync/lab-work-logs/pull",
  "/v1/sync/lab-work-logs/push",
  "/v1/imports/lab-work-logs/dry-run",
  "/v1/imports/lab-work-logs/commit",
  "/v1/imports/lab-work-logs/sessions"
];

const alwaysDisabledLabRoutes = [
  "/v1/sync/lab-work-logs/pull",
  "/v1/sync/lab-work-logs/push",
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

function uuid(number: number): string {
  return `00000000-0000-0000-0000-${number.toString().padStart(12, "0")}`;
}

function iso(minutes: number): string {
  return new Date(Date.UTC(2026, 5, 8, 15, minutes, 0)).toISOString();
}

function labEnvelope(number = 1, overrides: { record?: Partial<LabWorkLogEnvelope["record"]> } = {}): LabWorkLogEnvelope {
  const id = uuid(number);
  return {
    contractVersion: 1,
    recordType: "labWorkLog",
    record: {
      id,
      source: "inHouseLab",
      status: "inProgress",
      doctorName: "Synthetic Lab Doctor",
      patientDisplayKey: "SYNTHETIC, S9001",
      taskTypeKeys: ["customTray"],
      primaryTaskTypeKey: "customTray",
      workUnitCount: 1,
      batchWorkCount: 1,
      receivedAt: iso(0),
      dueAt: iso(60),
      startedAt: iso(5),
      pausedAt: null,
      completedAt: null,
      pausedDurationSeconds: 0,
      pauseIntervals: [],
      activeTaskStepKey: "customTray",
      activeTaskStepStartedAt: iso(5),
      autoResumeAt: null,
      taskStepTimings: [],
      linkedCDLCaseNumber: null,
      createdByTech: "Synthetic Tech",
      completedByTech: null,
      createdAt: iso(0),
      updatedAt: iso(10),
      isArchived: false,
      ...overrides.record
    },
    sync: {
      stableId: id,
      syncVersion: 1,
      createdAt: iso(0),
      updatedAt: iso(10),
      deletedAt: null,
      lastSyncedAt: null,
      baseSyncVersion: 0,
      updateSource: "iphone",
      sourceDeviceId: "synthetic-device",
      updatedByUserId: null,
      conflict: null
    }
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

  it("keeps lab sync, commit, and session routes disabled when future flags are manually toggled", async () => {
    const app = appWithConfig({
      labWorkLogSyncEnabled: true,
      labWorkLogImportEnabled: true,
      labWorkLogImportSessionEnabled: true
    });

    for (const route of alwaysDisabledLabRoutes) {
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

  it("requires admin role for the enabled lab import dry-run route", async () => {
    const app = appWithConfig({ labWorkLogImportEnabled: true });
    const payload = { labWorkLogs: [labEnvelope()] };

    const viewer = await app.inject({
      method: "POST",
      url: "/v1/imports/lab-work-logs/dry-run",
      headers: viewerHeaders,
      payload
    });
    const operator = await app.inject({
      method: "POST",
      url: "/v1/imports/lab-work-logs/dry-run",
      headers: operatorHeaders,
      payload
    });

    expect(viewer.statusCode).toBe(403);
    expect(operator.statusCode).toBe(403);
    expect(viewer.body).not.toContain("SYNTHETIC, S9001");
    expect(operator.body).not.toContain("Synthetic Lab Doctor");
    await app.close();
  });

  it("dry-runs projected lab rows with count-only output when explicitly enabled", async () => {
    const app = appWithConfig({ labWorkLogImportEnabled: true });
    const excluded = {
      ...labEnvelope(2),
      record: {
        ...labEnvelope(2).record,
        instructionNote: "Synthetic lab note must not echo",
        cardPhotoRelativePath: "synthetic-lab-card.jpg"
      }
    };

    const response = await app.inject({
      method: "POST",
      url: "/v1/imports/lab-work-logs/dry-run",
      headers: adminHeaders,
      payload: { labWorkLogs: [labEnvelope(), excluded] }
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({
      source: "lab_work_log_import",
      sourceType: "projected_lab_work_logs",
      recordsFound: 2,
      newRows: 1,
      skipped: 1,
      excludedFields: 1,
      committed: false
    });
    expect(response.body).not.toContain("SYNTHETIC, S9001");
    expect(response.body).not.toContain("Synthetic Lab Doctor");
    expect(response.body).not.toContain("Synthetic lab note");
    expect(response.body).not.toContain("synthetic-lab-card.jpg");
    expect(response.body).not.toContain(uuid(1));
    await app.close();
  });

  it("returns safe validation errors from the enabled lab import dry-run route", async () => {
    const app = appWithConfig({ labWorkLogImportEnabled: true });

    const invalid = await app.inject({
      method: "POST",
      url: "/v1/imports/lab-work-logs/dry-run",
      headers: adminHeaders,
      payload: { cdlCases: [] }
    });
    const oversizedBatch = await app.inject({
      method: "POST",
      url: "/v1/imports/lab-work-logs/dry-run",
      headers: adminHeaders,
      payload: { labWorkLogs: Array.from({ length: 101 }, (_, index) => labEnvelope(index + 1)) }
    });

    expect(invalid.statusCode).toBe(400);
    expect(invalid.json()).toEqual({ error: "invalid_payload" });
    expect(oversizedBatch.statusCode).toBe(400);
    expect(oversizedBatch.json()).toEqual({ error: "oversized_batch" });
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
