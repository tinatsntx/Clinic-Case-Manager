import { describe, expect, it } from "vitest";
import { buildApp } from "../src/app";
import { loadConfig, testConfig } from "../src/config";
import { MemoryCaseStore } from "../src/db/memoryStore";
import { BACKEND_EXPORT_AUDIT_RECORD_ID } from "../src/routes/exports";
import type { CDLCaseSyncEnvelope } from "../src/types";

// ─── Synthetic actors ─────────────────────────────────────────────────────────

const viewerHeaders = {
  "x-dev-user": "synthetic-viewer@example.invalid",
  "x-dev-role": "viewer"
};

const operatorHeaders = {
  "x-dev-user": "synthetic-operator@example.invalid",
  "x-dev-role": "operator"
};

const adminHeaders = {
  "x-dev-user": "synthetic-admin@example.invalid",
  "x-dev-role": "admin"
};

// ─── Synthetic records ────────────────────────────────────────────────────────

function syntheticCase(): CDLCaseSyncEnvelope {
  const id = "00000000-0000-0000-0000-000000009201";
  return {
    contractVersion: 1,
    recordType: "cdlCaseLog",
    record: {
      id,
      caseDate: "2026-06-01T14:00:00.000Z",
      direction: "Outgoing",
      status: "at-CDL",
      providerName: "Synthetic Export Provider",
      patientIdentifier: "SYNTHETIC, S9201",
      caseType: "Crown",
      priority: "routine",
      labName: "CDL",
      doctorCaseId: "SYN-EXP-9201",
      digitalCase: false,
      deliveryMode: "walk-over",
      product: "Synthetic Crown",
      tooth: null,
      shade: null,
      shipDate: null,
      estimatedArrivalAtCdl: null,
      requestedReturnDate: "2026-06-10T20:00:00.000Z",
      nextWalkoverDate: null,
      sentToCdlAt: "2026-06-01T15:00:00.000Z",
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
      createdAt: "2026-06-01T14:05:00.000Z",
      updatedAt: "2026-06-01T14:05:00.000Z",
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
  return { app: buildApp({ config: testConfig(overrides), store }), store };
}

// ─── Config flag ──────────────────────────────────────────────────────────────

describe("backend export config flag", () => {
  it("loads backendExportEnabled as false by default", () => {
    expect(loadConfig({}).backendExportEnabled).toBe(false);
    expect(loadConfig({ BACKEND_EXPORT_ENABLED: "true" }).backendExportEnabled).toBe(true);
    expect(loadConfig({ BACKEND_EXPORT_ENABLED: "false" }).backendExportEnabled).toBe(false);
  });
});

// ─── Route: disabled by default ──────────────────────────────────────────────

describe("GET /v1/exports/backend-data (disabled by default)", () => {
  it("returns 404 for all roles while disabled", async () => {
    const { app } = await appWithCase();
    for (const headers of [viewerHeaders, operatorHeaders, adminHeaders, {}]) {
      const response = await app.inject({ method: "GET", url: "/v1/exports/backend-data", headers });
      expect(response.statusCode).toBe(404);
      expect(response.json()).toEqual({ error: "not_found" });
    }
  });
});

// ─── Route: enabled ──────────────────────────────────────────────────────────

describe("GET /v1/exports/backend-data (enabled)", () => {
  it("requires admin role (viewer gets 403)", async () => {
    const { app } = await appWithCase({ backendExportEnabled: true });
    const response = await app.inject({ method: "GET", url: "/v1/exports/backend-data", headers: viewerHeaders });
    expect(response.statusCode).toBe(403);
  });

  it("requires admin role (operator gets 403)", async () => {
    const { app } = await appWithCase({ backendExportEnabled: true });
    const response = await app.inject({ method: "GET", url: "/v1/exports/backend-data", headers: operatorHeaders });
    expect(response.statusCode).toBe(403);
  });

  it("admin gets a valid export document with counts matching stored rows", async () => {
    const store = new MemoryCaseStore();
    await store.saveCase(syntheticCase());
    const app = buildApp({ config: testConfig({ backendExportEnabled: true }), store });

    const response = await app.inject({ method: "GET", url: "/v1/exports/backend-data", headers: adminHeaders });

    expect(response.statusCode).toBe(200);
    const body = response.json();
    expect(body.contractVersion).toBe(1);
    expect(typeof body.exportedAt).toBe("string");
    expect(body.counts.cdlCases).toBe(1);
    expect(body.counts.doctorContacts).toBe(0);
    expect(body.counts.pendingReviews).toBe(0);
    expect(body.counts.patients).toBe(0);
    expect(body.counts.taskItems).toBe(0);
    expect(body.counts.operationalAssets).toBe(0);
    expect(body.cdlCases).toHaveLength(1);
    expect(body.cdlCases[0].sync.stableId).toBe("00000000-0000-0000-0000-000000009201");
    expect(Array.isArray(body.doctorContacts)).toBe(true);
    expect(Array.isArray(body.pendingReviews)).toBe(true);
    expect(Array.isArray(body.patients)).toBe(true);
    expect(Array.isArray(body.taskItems)).toBe(true);
    expect(Array.isArray(body.operationalAssets)).toBe(true);
  });

  it("includes archived (soft-deleted) cases in the export", async () => {
    const store = new MemoryCaseStore();
    const activeCase = syntheticCase();
    await store.saveCase(activeCase);
    const deletedCase: CDLCaseSyncEnvelope = {
      ...syntheticCase(),
      sync: {
        ...syntheticCase().sync,
        stableId: "00000000-0000-0000-0000-000000009202",
        deletedAt: "2026-06-02T10:00:00.000Z"
      },
      record: {
        ...syntheticCase().record,
        id: "00000000-0000-0000-0000-000000009202"
      }
    };
    await store.saveCase(deletedCase, { allowIdempotentUpsert: true });
    const app = buildApp({ config: testConfig({ backendExportEnabled: true }), store });

    const response = await app.inject({ method: "GET", url: "/v1/exports/backend-data", headers: adminHeaders });

    expect(response.statusCode).toBe(200);
    const body = response.json();
    expect(body.counts.cdlCases).toBe(2);
    expect(body.cdlCases).toHaveLength(2);
  });

  it("records an audit event with metadata-only changedFields", async () => {
    const store = new MemoryCaseStore();
    await store.saveCase(syntheticCase());
    const app = buildApp({ config: testConfig({ backendExportEnabled: true }), store });

    const response = await app.inject({ method: "GET", url: "/v1/exports/backend-data", headers: adminHeaders });

    expect(response.statusCode).toBe(200);
    const auditEvents = await store.listAuditEvents(BACKEND_EXPORT_AUDIT_RECORD_ID);
    expect(auditEvents).toHaveLength(1);
    const event = auditEvents[0];
    expect(event.action).toBe("backend_export");
    expect(event.role).toBe("admin");
    expect(event.recordId).toBe(BACKEND_EXPORT_AUDIT_RECORD_ID);
    expect(event.sourceClient).toBe("web");
    // changedFields contains count summaries, not identifiers
    expect(event.changedFields.some((field) => field.startsWith("cdlCases:"))).toBe(true);
    // The export body legitimately carries the synced records; the
    // metadata-only rule applies to the AUDIT EVENT, which must never
    // echo patient identifiers.
    expect(JSON.stringify(event.changedFields)).not.toContain("SYNTHETIC, S9201");
  });

  it("export is metadata-only: response does not contain PHI patient identifiers in audit field", async () => {
    const store = new MemoryCaseStore();
    await store.saveCase(syntheticCase());
    const app = buildApp({ config: testConfig({ backendExportEnabled: true }), store });

    const response = await app.inject({ method: "GET", url: "/v1/exports/backend-data", headers: adminHeaders });

    expect(response.statusCode).toBe(200);
    const auditEvents = await store.listAuditEvents(BACKEND_EXPORT_AUDIT_RECORD_ID);
    // audit changedFields only contain count metadata
    const changedFields = auditEvents[0]?.changedFields ?? [];
    for (const field of changedFields) {
      expect(field).toMatch(/^[a-zA-Z]+:\d+$/);
    }
  });
});
