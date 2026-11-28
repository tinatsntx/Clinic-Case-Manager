import { Buffer } from "node:buffer";
import { describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { buildApp } from "../src/app";
import { testConfig } from "../src/config";
import { MemoryCaseStore } from "../src/db/memoryStore";
import { CDLCaseService } from "../src/services/cdlCaseService";
import { CDLCaseSyncService } from "../src/services/cdlCaseSyncService";
import type { CaseArchiveTransition } from "../src/db/types";
import type { AuditEvent, CDLCaseSyncEnvelope } from "../src/types";
import { zod3AcceptedOffsetDatetimes, zod3RejectedOffsetDatetimes } from "./helpers/zod3OffsetDatetimeCases";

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

function appWithStore(store = new MemoryCaseStore(), overrides = {}) {
  return buildApp({
    config: testConfig({
      iphoneBidirectionalSyncEnabled: true,
      ...overrides
    }),
    store
  });
}

function uuid(number: number): string {
  return `00000000-0000-0000-0000-${number.toString().padStart(12, "0")}`;
}

function iso(minutes: number): string {
  return new Date(Date.UTC(2026, 4, 29, 12, minutes, 0)).toISOString();
}

function envelope(number: number, overrides: Partial<CDLCaseSyncEnvelope> = {}): CDLCaseSyncEnvelope {
  const id = uuid(number);
  const syncOverrides = overrides.sync ?? {};
  const recordOverrides = overrides.record ?? {};
  return {
    contractVersion: 1,
    recordType: "cdlCaseLog",
    record: {
      id,
      caseDate: iso(0),
      direction: "Outgoing",
      status: "at-CDL",
      providerName: "Synthetic Provider",
      patientIdentifier: `SYNTHETIC, S${number.toString().padStart(4, "0")}`,
      caseType: "Crown",
      priority: "routine",
      labName: "CDL",
      doctorCaseId: `SYN-SYNC-${number}`,
      digitalCase: false,
      deliveryMode: "walk-over",
      product: "Synthetic Product",
      tooth: "12",
      shade: "A1",
      shipDate: iso(15),
      estimatedArrivalAtCdl: iso(20),
      requestedReturnDate: iso(30),
      nextWalkoverDate: iso(25),
      sentToCdlAt: iso(10),
      receivedFromCdlAt: null,
      completedAt: null,
      cdlLastStatusRequestSentAt: null,
      cdlFollowUpResponseSummary: null,
      cdlPromisedReturnDate: null,
      cdlFollowUpAfterDate: null,
      cdlFollowUpRecordedAt: null,
      needsReview: false,
      ...recordOverrides
    },
    sync: {
      stableId: id,
      syncVersion: 1,
      createdAt: iso(1),
      updatedAt: iso(number),
      deletedAt: null,
      lastSyncedAt: null,
      baseSyncVersion: 0,
      updateSource: "iphone",
      sourceDeviceId: "iphone-test-device",
      updatedByUserId: null,
      conflict: null,
      ...syncOverrides
    }
  };
}

function pushBody(change: Record<string, unknown>) {
  return {
    clientId: "iphone-test-device",
    changes: [change]
  };
}

function dashboardSnapshot(overrides: Record<string, unknown> = {}) {
  return {
    source: "iphone_dashboard",
    schemaVersion: 1,
    capturedAt: iso(45),
    deviceId: "iphone-test-device",
    counts: {
      patients: 453,
      openTasks: 0,
      dueTodayTasks: 0,
      casesOpen: 67,
      overdueCases: 9,
      reviewQueue: 0,
      inHouseLab: 1,
      overdueLab: 0,
      reports: 9,
      equipmentDue: 0,
      equipmentDueSoon: 0,
      assetDataMissing: 7
    },
    ...overrides
  };
}

function dashboardSnapshotV2(overrides: Record<string, unknown> = {}) {
  const base = dashboardSnapshot();
  return {
    ...base,
    schemaVersion: 2,
    counts: {
      ...base.counts,
      overdueCases: 2
    },
    overdue: {
      policyVersion: "ios_cdl_turnaround_v1",
      timeZone: "America/Chicago",
      caseStableIds: [uuid(1), uuid(2)]
    },
    ...overrides
  };
}

function upsertChange(item: CDLCaseSyncEnvelope, baseSyncVersion = item.sync.baseSyncVersion ?? 0) {
  return {
    stableId: item.sync.stableId,
    baseSyncVersion,
    clientUpdatedAt: item.sync.updatedAt,
    operation: "upsert",
    case: item
  };
}

function archiveChange(item: CDLCaseSyncEnvelope, baseSyncVersion = item.sync.syncVersion) {
  return {
    stableId: item.sync.stableId,
    baseSyncVersion,
    clientUpdatedAt: iso(55),
    operation: "archive"
  };
}

function cursorFor(stableId: string, changedAt = iso(1)): string {
  return Buffer.from(JSON.stringify({ v: 1, changedAt, stableId }), "utf8").toString("base64url");
}

const initialPushEpoch = { feedEpoch: uuid(80), reason: "initial" } as const;
const rebaselinePushEpoch = { feedEpoch: uuid(81), reason: "restore_rebaseline" } as const;

class RebaseliningCaseStore extends MemoryCaseStore {
  private epoch: typeof initialPushEpoch | typeof rebaselinePushEpoch = initialPushEpoch;

  constructor(cases: CDLCaseSyncEnvelope[] = []) {
    super(cases, initialPushEpoch);
  }

  override async readSyncFeedEpoch() {
    return this.epoch;
  }

  override async withSyncFeedItemTransaction<T>(stableId: string | null, write: () => Promise<T>): Promise<T> {
    const result = await super.withSyncFeedItemTransaction(stableId, write);
    this.epoch = rebaselinePushEpoch;
    return result;
  }
}

describe("admin case sync feed status", () => {
  it("requires an admin and returns only uncached status metadata with phone sync disabled", async () => {
    const archived = envelope(2);
    archived.sync.deletedAt = iso(12);
    const store = new MemoryCaseStore([envelope(1), archived]);
    const readStatus = vi.spyOn(store, "syncFeedStatus");
    const app = appWithStore(store, { iphoneBidirectionalSyncEnabled: false });
    const url = "/v1/sync/cdl-cases/feed-status";
    try {
      for (const headers of [viewerHeaders, operatorHeaders]) {
        const response = await app.inject({ method: "GET", url, headers });
        expect(response.statusCode).toBe(403);
        expect(response.headers["cache-control"]).toBe("private, no-store");
      }
      expect(readStatus).not.toHaveBeenCalled();

      const response = await app.inject({ method: "GET", url, headers: adminHeaders });
      expect(response.statusCode).toBe(200);
      expect(response.headers["cache-control"]).toBe("private, no-store");
      expect(response.json()).toEqual({
        feedEpoch: (await store.readSyncFeedEpoch()).feedEpoch,
        generation: "1",
        hasFutureRows: false,
        counts: { activeRows: 1, tombstoneRows: 1, futureRows: 0 }
      });

      readStatus.mockRejectedValueOnce(new Error("synthetic sensitive diagnostics"));
      const failed = await app.inject({ method: "GET", url, headers: adminHeaders });
      expect(failed.statusCode).toBe(503);
      expect(failed.headers["cache-control"]).toBe("private, no-store");
      expect(failed.json()).toEqual({ error: "sync_feed_status_unavailable" });
    } finally {
      await app.close();
    }
  });

  it("logs only the future-row code on startup", async () => {
    const store = new MemoryCaseStore();
    const initial = await store.syncFeedStatus();
    vi.spyOn(store, "syncFeedStatus").mockResolvedValue({
      ...initial,
      hasFutureRows: true,
      counts: { activeRows: 1, tombstoneRows: 0, futureRows: 1 }
    });
    const app = appWithStore(store, { databaseUrl: "postgresql://synthetic.invalid/unused" });
    const warn = vi.spyOn(app.log, "warn");
    try {
      await app.listen({ host: "127.0.0.1", port: 0 });
      await vi.waitFor(() => expect(warn.mock.calls).toEqual([[{
        component: "cdl_sync", operation: "check_feed", failureCode: "cdl_sync_feed_future_rows"
      }]]));
    } finally {
      warn.mockRestore();
      await app.close();
    }
  });
});

describe("bidirectional iPhone CDL case sync API foundation", () => {
  it("keeps pull and push disabled by default", async () => {
    const app = buildApp({ config: testConfig(), store: new MemoryCaseStore() });

    const unauthenticatedPull = await app.inject({
      method: "POST",
      url: "/v1/sync/cdl-cases/pull",
      payload: { clientId: "iphone-test-device" }
    });
    const pull = await app.inject({
      method: "POST",
      url: "/v1/sync/cdl-cases/pull",
      headers: viewerHeaders,
      payload: { clientId: "iphone-test-device" }
    });
    const push = await app.inject({
      method: "POST",
      url: "/v1/sync/cdl-cases/push",
      headers: operatorHeaders,
      payload: { clientId: "iphone-test-device", changes: [] }
    });
    const dashboardGet = await app.inject({
      method: "GET",
      url: "/v1/sync/iphone-dashboard",
      headers: viewerHeaders
    });
    const dashboardPut = await app.inject({
      method: "PUT",
      url: "/v1/sync/iphone-dashboard",
      headers: operatorHeaders,
      payload: dashboardSnapshot()
    });

    expect(unauthenticatedPull.statusCode).toBe(404);
    expect(pull.statusCode).toBe(404);
    expect(push.statusCode).toBe(404);
    expect(dashboardGet.statusCode).toBe(404);
    expect(dashboardPut.statusCode).toBe(404);
    await app.close();
  });

  it("requires auth, allows viewer pull, and rejects viewer push", async () => {
    const authApp = buildApp({
      config: testConfig({
        devAuthEnabled: false,
        authMode: "token",
        syncApiToken: "synthetic-token-for-sync-auth-test",
        iphoneBidirectionalSyncEnabled: true
      }),
      store: new MemoryCaseStore()
    });
    const unauthenticated = await authApp.inject({
      method: "POST",
      url: "/v1/sync/cdl-cases/pull",
      payload: { clientId: "iphone-test-device" }
    });
    expect(unauthenticated.statusCode).toBe(401);
    await authApp.close();

    const app = appWithStore();

    const viewerPull = await app.inject({
      method: "POST",
      url: "/v1/sync/cdl-cases/pull",
      headers: viewerHeaders,
      payload: { clientId: "iphone-test-device" }
    });
    const viewerPush = await app.inject({
      method: "POST",
      url: "/v1/sync/cdl-cases/push",
      headers: viewerHeaders,
      payload: { clientId: "iphone-test-device", changes: [] }
    });

    expect(viewerPull.statusCode).toBe(200);
    expect(viewerPull.json()).toMatchObject({ cases: [], tombstones: [], hasMore: false });
    expect(viewerPush.statusCode).toBe(403);
    await app.close();
  });

  it("accepts an empty operator push batch as a no-op", async () => {
    const app = appWithStore();

    const response = await app.inject({
      method: "POST",
      url: "/v1/sync/cdl-cases/push",
      headers: operatorHeaders,
      payload: { clientId: "iphone-test-device", changes: [] }
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({
      accepted: [],
      conflicts: [],
      rejected: []
    });
    await app.close();
  });

  it("validates cursor, limit, payload size, and batch size safely", async () => {
    const app = appWithStore(new MemoryCaseStore([envelope(1)]), {
      iphoneBidirectionalSyncMaxBatch: 1,
      iphoneBidirectionalSyncMaxBytes: 220
    });

    const malformedCursor = await app.inject({
      method: "POST",
      url: "/v1/sync/cdl-cases/pull",
      headers: viewerHeaders,
      payload: { clientId: "iphone-test-device", sinceCursor: "not-a-cursor" }
    });
    const unknownCursor = await app.inject({
      method: "POST",
      url: "/v1/sync/cdl-cases/pull",
      headers: viewerHeaders,
      payload: { clientId: "iphone-test-device", sinceCursor: cursorFor(uuid(99)) }
    });
    const limitTooLarge = await app.inject({
      method: "POST",
      url: "/v1/sync/cdl-cases/pull",
      headers: viewerHeaders,
      payload: { clientId: "iphone-test-device", limit: 2 }
    });
    const batchTooLarge = await app.inject({
      method: "POST",
      url: "/v1/sync/cdl-cases/push",
      headers: operatorHeaders,
      payload: { clientId: "iphone-test-device", changes: [{}, {}] }
    });
    const payloadTooLarge = await app.inject({
      method: "POST",
      url: "/v1/sync/cdl-cases/pull",
      headers: viewerHeaders,
      payload: { clientId: "iphone-test-device", filler: "x".repeat(500) }
    });

    expect(malformedCursor.statusCode).toBe(400);
    expect(malformedCursor.json()).toEqual({ error: "invalid_cursor" });
    expect(unknownCursor.statusCode).toBe(400);
    expect(unknownCursor.json()).toEqual({ error: "unknown_cursor" });
    expect(limitTooLarge.statusCode).toBe(400);
    expect(limitTooLarge.json()).toEqual({ error: "limit_too_large" });
    expect(batchTooLarge.statusCode).toBe(400);
    expect(batchTooLarge.json()).toEqual({ error: "batch_too_large" });
    expect(payloadTooLarge.statusCode).toBe(413);
    expect(payloadTooLarge.json()).toEqual({ error: "payload_too_large" });
    await app.close();
  });

  it("advertises an opaque epoch on pull and accepts it on push without changing the v3 cursor", async () => {
    const store = new MemoryCaseStore([envelope(1)]);
    const app = appWithStore(store);
    const pull = await app.inject({
      method: "POST", url: "/v1/sync/cdl-cases/pull", headers: viewerHeaders,
      payload: { clientId: "iphone-test-device" }
    });
    const { feedEpoch, nextCursor } = pull.json();
    const push = await app.inject({
      method: "POST", url: "/v1/sync/cdl-cases/push", headers: operatorHeaders,
      payload: { ...pushBody(upsertChange(envelope(2))), baseFeedEpoch: feedEpoch, baseCursor: nextCursor }
    });
    expect(pull.statusCode).toBe(200);
    expect(pull.json()).toEqual({
      serverTime: expect.any(String), feedEpoch: expect.any(String), nextCursor: expect.any(String),
      hasMore: false, cases: [envelope(1)], tombstones: []
    });
    expect(await store.readSyncFeedEpoch()).toEqual({ feedEpoch, reason: "initial" });
    expect(JSON.parse(Buffer.from(nextCursor, "base64url").toString("utf8"))).toEqual({
      v: 3, xid: "1", stableId: uuid(1)
    });
    expect(push.statusCode).toBe(200);
    expect(push.json()).toEqual({
      serverTime: expect.any(String), feedEpoch, nextCursor: expect.any(String),
      accepted: [expect.objectContaining({ stableId: uuid(2), status: "inserted" })],
      conflicts: [], rejected: [], unprocessed: []
    });
    await app.close();
  });

  it.each([1, 2])("replays a known v%i cursor on pull and still accepts it on push", async (v) => {
    const app = appWithStore(new MemoryCaseStore([envelope(1), envelope(2)]));
    const cursor = Buffer.from(JSON.stringify({ v, changedAt: iso(50), stableId: uuid(2) })).toString("base64url");
    const pull = await app.inject({
      method: "POST", url: "/v1/sync/cdl-cases/pull", headers: viewerHeaders,
      payload: { clientId: "iphone-test-device", sinceCursor: cursor }
    });
    const push = await app.inject({
      method: "POST", url: "/v1/sync/cdl-cases/push", headers: operatorHeaders,
      payload: { ...pushBody(upsertChange(envelope(3))), baseCursor: cursor }
    });
    expect(pull.statusCode).toBe(200);
    expect(pull.json().cases).toEqual([envelope(1), envelope(2)]);
    expect(JSON.parse(Buffer.from(pull.json().nextCursor, "base64url").toString("utf8")).v).toBe(3);
    expect(push.statusCode).toBe(200);
    expect(push.json().accepted[0].status).toBe("inserted");
    await app.close();
  });

  it("resets a cursor exactly at xmax on pull, targeted pull and push before any write", async () => {
    const store = new MemoryCaseStore([envelope(1)]);
    const app = appWithStore(store);
    const { feedEpoch, snapshotXmax, hasFutureRows } = await store.syncFeedStatus();
    expect(snapshotXmax).toBe("2");
    expect(hasFutureRows).toBe(false);
    const cursor = Buffer.from(JSON.stringify({ v: 3, xid: snapshotXmax, stableId: uuid(1) })).toString("base64url");
    for (const payload of [
      { clientId: "iphone-test-device", sinceCursor: cursor },
      { clientId: "iphone-test-device", sinceCursor: cursor, stableIds: [uuid(1)] }
    ]) {
      const pull = await app.inject({
        method: "POST", url: "/v1/sync/cdl-cases/pull", headers: viewerHeaders, payload
      });
      expect(pull.statusCode).toBe(410);
      expect(pull.json()).toEqual({ error: "cursor_reset", feedEpoch });
    }
    const push = await app.inject({
      method: "POST", url: "/v1/sync/cdl-cases/push", headers: operatorHeaders,
      payload: { ...pushBody(upsertChange(envelope(2))), baseCursor: cursor, baseFeedEpoch: feedEpoch }
    });
    expect(push.statusCode).toBe(410);
    expect(push.json()).toEqual({ error: "cursor_reset", feedEpoch });
    expect(await store.getCase(uuid(2))).toBeNull();
    expect(await store.listAuditEvents()).toEqual([]);
    await app.close();
  });

  it("shows the first committed item during a pull and rolls back the next item on audit failure", async () => {
    const first = envelope(1);
    const second = envelope(2);
    let auditStarted!: () => void;
    let failAudit!: () => void;
    const atSecondAudit = new Promise<void>(resolve => { auditStarted = resolve; });
    const allowFailure = new Promise<void>(resolve => { failAudit = resolve; });
    const store = new class extends MemoryCaseStore {
      override async addAuditEvent(event: AuditEvent): Promise<void> {
        await super.addAuditEvent(event);
        if (event.action === "create" && event.recordId === second.sync.stableId) {
          auditStarted();
          await allowFailure;
          throw new Error("Synthetic audit failure");
        }
      }
    }();
    const service = new CDLCaseSyncService(store, 100, 1_048_576);
    const actor = { id: "synthetic-operator", role: "operator", authMode: "dev" } as const;
    const clientId = "synthetic-phone";
    const push = service.push({ clientId, changes: [upsertChange(first), upsertChange(second)] }, actor);
    const failure = expect(push).rejects.toMatchObject({
      failureCode: "cdl_sync_push_failed",
      cause: { message: "Synthetic audit failure" }
    });
    void failure.catch(() => {});
    try {
      await Promise.race([atSecondAudit, push]);
      const pull = await service.pull({ clientId }, actor);
      expect(pull.cases.map(item => item.sync.stableId)).toEqual([first.sync.stableId]);
      expect(pull.nextCursor).toBe(Buffer.from(JSON.stringify({
        v: 3, xid: "1", stableId: first.sync.stableId
      })).toString("base64url"));
      expect(await store.listAuditEvents(first.sync.stableId)).toMatchObject([{ action: "create" }]);
      expect(await store.getCase(second.sync.stableId)).toBeNull();
      expect(await store.listAuditEvents(second.sync.stableId)).toEqual([]);
    } finally {
      failAudit();
      await failure;
    }
    expect(await store.readCaseSyncPage({ limit: 10 })).toMatchObject({
      snapshotXmax: "2", rows: [{ position: { xid: "1", stableId: first.sync.stableId } }]
    });
    expect(await store.getCase(second.sync.stableId)).toBeNull();
    expect(await store.listAuditEvents(second.sync.stableId)).toEqual([]);
  });

  it("reports remaining items as unprocessed without writing or auditing them after an epoch change", async () => {
    const second = envelope(2);
    const store = new RebaseliningCaseStore([second]);
    const service = new CDLCaseSyncService(store, 100, 1_048_576);
    const actor = { id: "synthetic-admin", role: "admin", authMode: "dev" } as const;
    const changes = [upsertChange(envelope(1)), archiveChange(second), upsertChange(envelope(3))];
    const push = await service.push({ clientId: "synthetic-phone", changes }, actor);

    expect(push).toMatchObject({
      feedEpoch: rebaselinePushEpoch.feedEpoch,
      nextCursor: null,
      accepted: [{ stableId: uuid(1), status: "inserted" }],
      conflicts: [],
      rejected: [],
      unprocessed: [
        { stableId: uuid(2), operation: "archive", reason: "feed_epoch_changed" },
        { stableId: uuid(3), operation: "upsert", reason: "feed_epoch_changed" }
      ]
    });
    expect(await store.getCase(uuid(1))).not.toBeNull();
    expect(await store.listAuditEvents(uuid(1))).toMatchObject([{ action: "create" }]);
    expect(await store.getCase(uuid(2))).toEqual(second);
    expect(await store.getCase(uuid(3))).toBeNull();
    expect(await store.listAuditEvents(uuid(2))).toEqual([]);
    expect(await store.listAuditEvents(uuid(3))).toEqual([]);
    expect(await store.listAuditEvents(undefined, { action: "iphone_sync_push" })).toMatchObject([
      { changedFields: ["accepted:1", "conflicts:0", "rejected:0"] }
    ]);
    expect(service.syncFeedMetrics()).toEqual({ cdl_sync_epochless_push_rejections_total: 1 });
  });

  it("keeps the partial HTTP response compatible with push decoders that ignore unknown fields", async () => {
    const app = appWithStore(new RebaseliningCaseStore());
    // Both Swift Codable models decode only their declared top-level keys.
    const legacySchema = z.object({
      serverTime: z.iso.datetime(),
      nextCursor: z.string().nullable(),
      accepted: z.array(z.unknown()),
      conflicts: z.array(z.unknown()),
      rejected: z.array(z.unknown())
    });
    const epochAwareSchema = legacySchema.extend({ feedEpoch: z.string().optional() });

    try {
      const push = await app.inject({
        method: "POST", url: "/v1/sync/cdl-cases/push", headers: operatorHeaders,
        payload: {
          clientId: "synthetic-phone", baseFeedEpoch: initialPushEpoch.feedEpoch,
          changes: [upsertChange(envelope(1)), upsertChange(envelope(2))]
        }
      });
      expect(push.statusCode).toBe(200);
      const { unprocessed, feedEpoch, ...legacyFields } = push.json();
      expect(unprocessed).toEqual([{ stableId: uuid(2), operation: "upsert", reason: "feed_epoch_changed" }]);
      expect(feedEpoch).toBe(rebaselinePushEpoch.feedEpoch);
      expect(legacySchema.parse(push.json())).toEqual(legacyFields);
      expect(epochAwareSchema.parse(push.json())).toEqual({ ...legacyFields, feedEpoch });
    } finally {
      await app.close();
    }
  });

  it("accepts an epoch-less legacy push before any rebaseline and leaves the counter at zero", async () => {
    const store = new MemoryCaseStore();
    const app = appWithStore(store);
    const { feedEpoch } = await store.readSyncFeedEpoch();
    const push = await app.inject({
      method: "POST", url: "/v1/sync/cdl-cases/push", headers: operatorHeaders,
      payload: pushBody(upsertChange(envelope(1)))
    });
    expect(push.statusCode).toBe(200);
    expect(push.json()).toMatchObject({ feedEpoch, accepted: [{ status: "inserted" }] });
    expect(await store.getCase(uuid(1))).not.toBeNull();
    const metrics = await app.inject({ url: "/v1/sync/cdl-cases/metrics", headers: adminHeaders });
    expect(metrics.statusCode).toBe(200);
    expect(metrics.json()).toEqual({ cdl_sync_epochless_push_rejections_total: 0 });
    await app.close();
  });

  it("resets both stale and missing epochs before any write and counts only missing epochs", async () => {
    const feedEpoch = uuid(80);
    const store = new MemoryCaseStore([], { feedEpoch, reason: "restore_rebaseline" });
    const app = appWithStore(store);
    const body = pushBody(upsertChange(envelope(1)));
    for (const payload of [{ ...body, baseFeedEpoch: uuid(79) }, body, { ...body, changes: [] }]) {
      const push = await app.inject({
        method: "POST", url: "/v1/sync/cdl-cases/push", headers: operatorHeaders, payload
      });
      expect(push.statusCode).toBe(410);
      expect(push.json()).toEqual({ error: "cursor_reset", feedEpoch });
    }
    expect(await store.listCases(true)).toEqual([]);
    expect(await store.listAuditEvents()).toEqual([]);
    const metrics = await app.inject({ url: "/v1/sync/cdl-cases/metrics", headers: adminHeaders });
    expect(metrics.statusCode).toBe(200);
    expect(metrics.headers["cache-control"]).toBe("private, no-store");
    expect(metrics.json()).toEqual({ cdl_sync_epochless_push_rejections_total: 2 });
    for (const headers of [viewerHeaders, operatorHeaders]) {
      expect((await app.inject({ url: "/v1/sync/cdl-cases/metrics", headers })).statusCode).toBe(403);
    }
    const retry = await app.inject({
      method: "POST", url: "/v1/sync/cdl-cases/push", headers: operatorHeaders,
      payload: { ...body, baseFeedEpoch: feedEpoch }
    });
    expect(retry.statusCode).toBe(200);
    expect(retry.json()).toMatchObject({ feedEpoch, accepted: [{ status: "inserted" }] });
    await app.close();
  });

  it("pulls changed cases with deterministic pagination and opaque cursors", async () => {
    const first = envelope(1, { sync: { ...envelope(1).sync, updatedAt: iso(5) } });
    const second = envelope(2, { sync: { ...envelope(2).sync, updatedAt: iso(5) } });
    const third = envelope(3, { sync: { ...envelope(3).sync, updatedAt: iso(6) } });
    const app = appWithStore(new MemoryCaseStore([third, second, first]), { iphoneBidirectionalSyncMaxBatch: 2 });

    const pageOne = await app.inject({
      method: "POST",
      url: "/v1/sync/cdl-cases/pull",
      headers: viewerHeaders,
      payload: { clientId: "iphone-test-device", limit: 2 }
    });
    const bodyOne = pageOne.json();
    const pageTwo = await app.inject({
      method: "POST",
      url: "/v1/sync/cdl-cases/pull",
      headers: viewerHeaders,
      payload: { clientId: "iphone-test-device", sinceCursor: bodyOne.nextCursor, limit: 2 }
    });

    expect(pageOne.statusCode).toBe(200);
    expect(bodyOne.cases.map((item: CDLCaseSyncEnvelope) => item.sync.stableId)).toEqual([uuid(1), uuid(2)]);
    expect(bodyOne.hasMore).toBe(true);
    expect(bodyOne.nextCursor).toEqual(expect.any(String));
    expect(bodyOne.nextCursor).not.toContain(uuid(2));
    expect(pageTwo.statusCode).toBe(200);
    expect(pageTwo.json().cases.map((item: CDLCaseSyncEnvelope) => item.sync.stableId)).toEqual([uuid(3)]);
    expect(pageTwo.json().hasMore).toBe(false);
    await app.close();
  });

  it("pulls requested stable IDs even when the normal cursor is past them", async () => {
    const first = envelope(1, {
      record: { ...envelope(1).record, patientIdentifier: "SMITH, Q7826" },
      sync: { ...envelope(1).sync, updatedAt: iso(5) }
    });
    const second = envelope(2, { sync: { ...envelope(2).sync, updatedAt: iso(10) } });
    const cursorPastFirst = cursorFor(uuid(2), iso(10));
    const app = appWithStore(new MemoryCaseStore([second, first]));

    const response = await app.inject({
      method: "POST",
      url: "/v1/sync/cdl-cases/pull",
      headers: viewerHeaders,
      payload: {
        clientId: "iphone-test-device",
        sinceCursor: cursorPastFirst,
        stableIds: [uuid(1)]
      }
    });

    expect(response.statusCode).toBe(200);
    expect(response.json().cases.map((item: CDLCaseSyncEnvelope) => item.sync.stableId)).toEqual([uuid(1)]);
    expect(response.json().cases[0].record.patientIdentifier).toBe("SMITH, Q7826");
    expect(response.json().nextCursor).toBe(cursorPastFirst);
    expect(response.json().hasMore).toBe(false);
    await app.close();
  });

  it("pushes new and current upserts for operator and admin roles", async () => {
    const store = new MemoryCaseStore();
    const app = appWithStore(store);
    const firstBase = envelope(1);
    const first = envelope(1, {
      record: { ...firstBase.record, doctorCaseId: "CN911468-1", patientIdentifier: "SMITH, Q7826" }
    });

    const inserted = await app.inject({
      method: "POST",
      url: "/v1/sync/cdl-cases/push",
      headers: operatorHeaders,
      payload: pushBody(upsertChange(first, 0))
    });
    const updatedEnvelope = envelope(1, {
      record: { ...first.record, status: "completed" },
      sync: { ...first.sync, syncVersion: 1, baseSyncVersion: 1, updatedAt: iso(20) }
    });
    const updated = await app.inject({
      method: "POST",
      url: "/v1/sync/cdl-cases/push",
      headers: adminHeaders,
      payload: pushBody(upsertChange(updatedEnvelope, 1))
    });

    expect(inserted.statusCode).toBe(200);
    expect(inserted.json().accepted[0]).toMatchObject({ stableId: uuid(1), operation: "upsert", status: "inserted", syncVersion: 1 });
    expect(inserted.json().accepted[0].case.record.patientIdentifier).toBe("SMITH, Q7826");
    expect(updated.statusCode).toBe(200);
    expect(updated.json().accepted[0]).toMatchObject({ stableId: uuid(1), operation: "upsert", status: "updated", syncVersion: 2 });
    expect((await store.getCase(uuid(1)))?.record.status).toBe("completed");
    expect((await store.getCase(uuid(1)))?.record.doctorCaseId).toBe("CN911468-1");
    expect((await store.getCase(uuid(1)))?.record.patientIdentifier).toBe("SMITH, Q7826");
    expect((await store.getCase(uuid(1)))?.record.deliveryMode).toBe("walk-over");
    expect((await store.getCase(uuid(1)))?.record.shipDate).toBe(iso(15));
    await app.close();
  });

  it("uses server-side ordering timestamps for accepted iPhone upserts", async () => {
    const store = new MemoryCaseStore();
    const app = appWithStore(store);
    const staleOfflineEditTime = "2000-01-01T00:00:00.000Z";
    const item = envelope(1, { sync: { ...envelope(1).sync, updatedAt: staleOfflineEditTime } });

    const inserted = await app.inject({
      method: "POST",
      url: "/v1/sync/cdl-cases/push",
      headers: operatorHeaders,
      payload: pushBody(upsertChange(item, 0))
    });
    const saved = await store.getCase(uuid(1));

    expect(inserted.statusCode).toBe(200);
    expect(saved?.sync.updatedAt).not.toBe(staleOfflineEditTime);
    expect(Date.parse(saved?.sync.updatedAt ?? "")).toBeGreaterThan(Date.parse(staleOfflineEditTime));
    await app.close();
  });

  it("treats repeated same push as idempotent unchanged", async () => {
    const app = appWithStore();
    const item = envelope(1);

    const first = await app.inject({
      method: "POST",
      url: "/v1/sync/cdl-cases/push",
      headers: operatorHeaders,
      payload: pushBody(upsertChange(item, 0))
    });
    const retry = await app.inject({
      method: "POST",
      url: "/v1/sync/cdl-cases/push",
      headers: operatorHeaders,
      payload: pushBody(upsertChange(item, 0))
    });

    expect(first.json().accepted[0].status).toBe("inserted");
    expect(retry.statusCode).toBe(200);
    expect(retry.json().accepted[0]).toMatchObject({ stableId: uuid(1), operation: "upsert", status: "unchanged", syncVersion: 1 });
    expect(retry.json().conflicts).toHaveLength(0);
    await app.close();
  });

  it("reports stale, backend-newer, and soft-deleted upsert conflicts", async () => {
    const current = envelope(1, { sync: { ...envelope(1).sync, syncVersion: 3, baseSyncVersion: 2, updatedAt: iso(30) } });
    const deleted = envelope(2, { sync: { ...envelope(2).sync, syncVersion: 2, baseSyncVersion: 1, updatedAt: iso(20), deletedAt: iso(20) } });
    const app = appWithStore(new MemoryCaseStore([current, deleted]));
    const stale = envelope(1, {
      record: { ...current.record, status: "completed" },
      sync: { ...current.sync, baseSyncVersion: 1, updatedAt: iso(10) }
    });
    const sameTimeMismatch = envelope(1, {
      record: { ...current.record, status: "rework", deliveryMode: "digital" },
      sync: { ...current.sync, baseSyncVersion: 2, updatedAt: iso(31) }
    });

    const staleResponse = await app.inject({
      method: "POST",
      url: "/v1/sync/cdl-cases/push",
      headers: operatorHeaders,
      payload: pushBody(upsertChange(stale, 1))
    });
    const mismatchResponse = await app.inject({
      method: "POST",
      url: "/v1/sync/cdl-cases/push",
      headers: operatorHeaders,
      payload: pushBody(upsertChange(sameTimeMismatch, 2))
    });
    const deletedResponse = await app.inject({
      method: "POST",
      url: "/v1/sync/cdl-cases/push",
      headers: operatorHeaders,
      payload: pushBody(upsertChange(envelope(2, { sync: { ...deleted.sync, deletedAt: null, baseSyncVersion: 2, updatedAt: iso(25) } }), 2))
    });

    expect(staleResponse.json().conflicts[0]).toMatchObject({ stableId: uuid(1), reason: "backend_newer", serverSyncVersion: 3 });
    expect(mismatchResponse.json().conflicts[0]).toMatchObject({ stableId: uuid(1), reason: "sync_version_mismatch", serverSyncVersion: 3 });
    expect(mismatchResponse.json().conflicts[0].conflictingFields).toEqual(expect.arrayContaining(["deliveryMode", "status"]));
    expect(deletedResponse.json().conflicts[0]).toMatchObject({ stableId: uuid(2), reason: "backend_deleted" });
    await app.close();
  });

  it("archives current cases, rejects stale archives, and pulls tombstones", async () => {
    const current = envelope(1, { sync: { ...envelope(1).sync, syncVersion: 1, baseSyncVersion: 0, updatedAt: iso(10) } });
    const other = envelope(2, { sync: { ...envelope(2).sync, syncVersion: 3, baseSyncVersion: 2, updatedAt: iso(30) } });
    const app = appWithStore(new MemoryCaseStore([current, other]));

    const archived = await app.inject({
      method: "POST",
      url: "/v1/sync/cdl-cases/push",
      headers: adminHeaders,
      payload: pushBody(archiveChange(current, 1))
    });
    const staleArchive = await app.inject({
      method: "POST",
      url: "/v1/sync/cdl-cases/push",
      headers: adminHeaders,
      payload: pushBody(archiveChange(other, 1))
    });
    const pull = await app.inject({
      method: "POST",
      url: "/v1/sync/cdl-cases/pull",
      headers: viewerHeaders,
      payload: { clientId: "iphone-test-device" }
    });

    expect(archived.json().accepted[0]).toMatchObject({ stableId: uuid(1), operation: "archive", status: "archived" });
    expect(archived.json().accepted[0].tombstone.deletedAt).toEqual(expect.any(String));
    expect(staleArchive.json().conflicts[0]).toMatchObject({ stableId: uuid(2), operation: "archive" });
    expect(pull.json().tombstones.map((item: { stableId: string }) => item.stableId)).toContain(uuid(1));
    await app.close();
  });

  it("returns partial batch accepted, conflict, and rejected arrays", async () => {
    const current = envelope(2, { sync: { ...envelope(2).sync, syncVersion: 4, baseSyncVersion: 3, updatedAt: iso(40) } });
    const app = appWithStore(new MemoryCaseStore([current]));
    const valid = envelope(1);
    const stale = envelope(2, { record: { ...current.record, status: "completed" }, sync: { ...current.sync, baseSyncVersion: 1, updatedAt: iso(20) } });

    const response = await app.inject({
      method: "POST",
      url: "/v1/sync/cdl-cases/push",
      headers: operatorHeaders,
      payload: {
        clientId: "iphone-test-device",
        changes: [
          upsertChange(valid, 0),
          upsertChange(stale, 1),
          { stableId: "not-a-uuid", operation: "upsert", clientUpdatedAt: iso(1) }
        ]
      }
    });

    expect(response.statusCode).toBe(200);
    expect(response.json().accepted).toHaveLength(1);
    expect(response.json().conflicts).toHaveLength(1);
    expect(response.json().rejected).toEqual([{ stableId: null, operation: "upsert", error: "invalid_change" }]);
    await app.close();
  });

  it("rejects missing case/base fields without failing the whole push", async () => {
    const app = appWithStore();
    const missingCase = {
      stableId: uuid(1),
      baseSyncVersion: 0,
      clientUpdatedAt: iso(1),
      operation: "upsert"
    };
    const missingBase = {
      stableId: uuid(2),
      clientUpdatedAt: iso(2),
      operation: "archive"
    };

    const response = await app.inject({
      method: "POST",
      url: "/v1/sync/cdl-cases/push",
      headers: operatorHeaders,
      payload: { clientId: "iphone-test-device", changes: [missingCase, missingBase] }
    });

    expect(response.statusCode).toBe(200);
    expect(response.json().accepted).toHaveLength(0);
    expect(response.json().rejected).toEqual([
      { stableId: uuid(1), operation: "upsert", error: "invalid_case" },
      { stableId: uuid(2), operation: "archive", error: "invalid_change" }
    ]);
    await app.close();
  });

  it("accepts legacy iPhone rows with blank provider and case type", async () => {
    const app = appWithStore();
    const legacy = envelope(1, {
      record: {
        ...envelope(1).record,
        providerName: "",
        caseType: ""
      }
    });

    const response = await app.inject({
      method: "POST",
      url: "/v1/sync/cdl-cases/push",
      headers: operatorHeaders,
      payload: pushBody(upsertChange(legacy, 0))
    });

    expect(response.statusCode).toBe(200);
    expect(response.json().rejected).toEqual([]);
    expect(response.json().accepted).toHaveLength(1);
    expect(response.json().accepted[0].case.record.providerName).toBe("");
    expect(response.json().accepted[0].case.record.caseType).toBe("");
    await app.close();
  });

  it("returns a field-safe invalid case code without raw payload values", async () => {
    const app = appWithStore();
    const oversizedProduct = "synthetic-product-value-that-should-not-be-echoed".repeat(8);
    const invalid = envelope(1, {
      record: {
        ...envelope(1).record,
        product: oversizedProduct
      }
    });

    const response = await app.inject({
      method: "POST",
      url: "/v1/sync/cdl-cases/push",
      headers: operatorHeaders,
      payload: pushBody(upsertChange(invalid, 0))
    });

    const bodyText = response.body;

    expect(response.statusCode).toBe(200);
    expect(response.json().accepted).toHaveLength(0);
    expect(response.json().rejected).toEqual([
      { stableId: uuid(1), operation: "upsert", error: "invalid_case_record_product" }
    ]);
    expect(bodyText).not.toContain(oversizedProduct);
    await app.close();
  });

  it("returns a field-safe invalid tooth code without raw payload values", async () => {
    const app = appWithStore();
    const oversizedTooth = "synthetic-tooth-value-that-should-not-be-echoed".repeat(3);
    const invalid = envelope(1, {
      record: {
        ...envelope(1).record,
        tooth: oversizedTooth
      }
    });

    const response = await app.inject({
      method: "POST",
      url: "/v1/sync/cdl-cases/push",
      headers: operatorHeaders,
      payload: pushBody(upsertChange(invalid, 0))
    });

    const bodyText = response.body;

    expect(response.statusCode).toBe(200);
    expect(response.json().accepted).toHaveLength(0);
    expect(response.json().rejected).toEqual([
      { stableId: uuid(1), operation: "upsert", error: "invalid_case_record_tooth" }
    ]);
    expect(bodyText).not.toContain(oversizedTooth);
    await app.close();
  });

  it("returns a safe record-level code for unrecognized case fields", async () => {
    const app = appWithStore();
    const hiddenValue = "unexpected-value-that-should-not-be-echoed";
    const invalid = {
      ...envelope(1),
      record: {
        ...envelope(1).record,
        unexpectedSyncField: hiddenValue
      }
    } as unknown as CDLCaseSyncEnvelope;

    const response = await app.inject({
      method: "POST",
      url: "/v1/sync/cdl-cases/push",
      headers: operatorHeaders,
      payload: pushBody(upsertChange(invalid, 0))
    });

    const bodyText = response.body;

    expect(response.statusCode).toBe(200);
    expect(response.json().accepted).toHaveLength(0);
    expect(response.json().rejected).toEqual([
      { stableId: uuid(1), operation: "upsert", error: "invalid_case_record_unrecognized_key" }
    ]);
    expect(bodyText).not.toContain("unexpectedSyncField");
    expect(bodyText).not.toContain(hiddenValue);
    await app.close();
  });

  it("pull after push returns accepted changes and sync audit is metadata only", async () => {
    const store = new MemoryCaseStore();
    const app = appWithStore(store);
    const item = envelope(1);

    const pushed = await app.inject({
      method: "POST",
      url: "/v1/sync/cdl-cases/push",
      headers: operatorHeaders,
      payload: pushBody(upsertChange(item, 0))
    });
    const pulled = await app.inject({
      method: "POST",
      url: "/v1/sync/cdl-cases/pull",
      headers: viewerHeaders,
      payload: { clientId: "iphone-test-device" }
    });
    const audit = await store.listAuditEvents();
    const syncAudit = audit.filter((event) => event.action.startsWith("iphone_sync_"));
    const auditText = JSON.stringify(syncAudit);

    expect(pushed.json().accepted[0].stableId).toBe(uuid(1));
    expect(pulled.json().cases.map((caseRecord: CDLCaseSyncEnvelope) => caseRecord.sync.stableId)).toContain(uuid(1));
    expect(syncAudit.map((event) => event.action)).toEqual(expect.arrayContaining(["iphone_sync_push", "iphone_sync_pull"]));
    expect(auditText).not.toContain("SYNTHETIC, S0001");
    expect(auditText).not.toContain("Synthetic Provider");
    expect(auditText).not.toContain("caseType");
    await app.close();
  });

  it("stores a counts-only iPhone dashboard snapshot for web parity", async () => {
    const app = appWithStore();

    const before = await app.inject({
      method: "GET",
      url: "/v1/sync/iphone-dashboard",
      headers: viewerHeaders
    });
    const viewerWrite = await app.inject({
      method: "PUT",
      url: "/v1/sync/iphone-dashboard",
      headers: viewerHeaders,
      payload: dashboardSnapshot()
    });
    const saved = await app.inject({
      method: "PUT",
      url: "/v1/sync/iphone-dashboard",
      headers: operatorHeaders,
      payload: dashboardSnapshot()
    });
    const read = await app.inject({
      method: "GET",
      url: "/v1/sync/iphone-dashboard",
      headers: viewerHeaders
    });

    expect(before.statusCode).toBe(200);
    expect(before.json()).toEqual({ snapshot: null });
    expect(viewerWrite.statusCode).toBe(403);
    expect(saved.statusCode).toBe(200);
    expect(saved.json().snapshot).toMatchObject({
      source: "iphone_dashboard",
      schemaVersion: 1,
      deviceId: "iphone-test-device",
      counts: {
        patients: 453,
        casesOpen: 67,
        inHouseLab: 1,
        reports: 9,
        assetDataMissing: 7
      },
      updatedByActorId: "synthetic-operator"
    });
    expect(read.json().snapshot.counts.casesOpen).toBe(67);
    expect(saved.json().snapshot).not.toHaveProperty("overdue");
    expect(JSON.stringify(read.json())).not.toContain("SYNTHETIC,");
    await app.close();
  });

  it("stores authoritative overdue case IDs from a v2 iPhone dashboard snapshot", async () => {
    const app = appWithStore();

    const saved = await app.inject({
      method: "PUT",
      url: "/v1/sync/iphone-dashboard",
      headers: operatorHeaders,
      payload: dashboardSnapshotV2()
    });
    const read = await app.inject({
      method: "GET",
      url: "/v1/sync/iphone-dashboard",
      headers: viewerHeaders
    });

    expect(saved.statusCode).toBe(200);
    expect(saved.json().snapshot).toMatchObject({
      schemaVersion: 2,
      counts: { overdueCases: 2 },
      overdue: {
        policyVersion: "ios_cdl_turnaround_v1",
        timeZone: "America/Chicago",
        caseStableIds: [uuid(1), uuid(2)]
      }
    });
    expect(read.json().snapshot.overdue.caseStableIds).toEqual([uuid(1), uuid(2)]);
    expect(JSON.stringify(read.json())).not.toContain("SYNTHETIC,");
    await app.close();
  });

  it("canonicalizes v2 IDs and preserves an authoritative empty overdue set", async () => {
    const app = appWithStore();
    const laterId = "AAAAAAAA-AAAA-4AAA-8AAA-AAAAAAAAAAAB";
    const earlierId = "AAAAAAAA-AAAA-4AAA-8AAA-AAAAAAAAAAAA";
    const canonicalized = dashboardSnapshotV2({
      overdue: {
        policyVersion: "ios_cdl_turnaround_v1",
        timeZone: "America/Chicago",
        caseStableIds: [laterId, earlierId]
      }
    });

    const saved = await app.inject({
      method: "PUT",
      url: "/v1/sync/iphone-dashboard",
      headers: operatorHeaders,
      payload: canonicalized
    });
    expect(saved.statusCode).toBe(200);
    expect(saved.json().snapshot.overdue.caseStableIds).toEqual([
      earlierId.toLowerCase(),
      laterId.toLowerCase()
    ]);

    const empty = dashboardSnapshotV2({
      capturedAt: iso(50),
      counts: { ...dashboardSnapshotV2().counts, overdueCases: 0 },
      overdue: {
        policyVersion: "ios_cdl_turnaround_v1",
        timeZone: "America/Chicago",
        caseStableIds: []
      }
    });
    const savedEmpty = await app.inject({
      method: "PUT",
      url: "/v1/sync/iphone-dashboard",
      headers: operatorHeaders,
      payload: empty
    });
    expect(savedEmpty.statusCode).toBe(200);
    expect(savedEmpty.json().snapshot).toMatchObject({
      schemaVersion: 2,
      counts: { overdueCases: 0 },
      overdue: { caseStableIds: [] }
    });
    await app.close();
  });

  it("rejects invalid v2 overdue ID details without echoing identifiers", async () => {
    const app = appWithStore();
    const secretUuid = uuid(91);
    const payloads = [
      dashboardSnapshotV2({
        overdue: {
          policyVersion: "ios_cdl_turnaround_v1",
          timeZone: "America/Chicago",
          caseStableIds: [secretUuid, secretUuid]
        }
      }),
      dashboardSnapshotV2({
        overdue: {
          policyVersion: "ios_cdl_turnaround_v1",
          timeZone: "America/Chicago",
          caseStableIds: [secretUuid]
        }
      }),
      dashboardSnapshotV2({
        overdue: {
          policyVersion: "ios_cdl_turnaround_v1",
          timeZone: "America/Chicago",
          caseStableIds: [secretUuid, "not-a-uuid"]
        }
      }),
      dashboardSnapshotV2({
        overdue: {
          policyVersion: "unknown-policy",
          timeZone: "Not/A-Time-Zone",
          caseStableIds: [uuid(1), uuid(2)]
        }
      })
    ];

    for (const payload of payloads) {
      const response = await app.inject({
        method: "PUT",
        url: "/v1/sync/iphone-dashboard",
        headers: operatorHeaders,
        payload
      });
      expect(response.statusCode).toBe(400);
      expect(response.json()).toEqual({ error: "validation_failed" });
      expect(response.body).not.toContain(secretUuid);
    }
    await app.close();
  });

  it("atomically keeps v2 authority during concurrent v1 and v2 uploads", async () => {
    const app = appWithStore();

    const [v1Response, v2Response] = await Promise.all([
      app.inject({
        method: "PUT",
        url: "/v1/sync/iphone-dashboard",
        headers: operatorHeaders,
        payload: dashboardSnapshot({ capturedAt: iso(60) })
      }),
      app.inject({
        method: "PUT",
        url: "/v1/sync/iphone-dashboard",
        headers: operatorHeaders,
        payload: dashboardSnapshotV2({ capturedAt: iso(10) })
      })
    ]);
    const read = await app.inject({
      method: "GET",
      url: "/v1/sync/iphone-dashboard",
      headers: viewerHeaders
    });

    expect(v1Response.statusCode).toBe(200);
    expect(v2Response.statusCode).toBe(200);
    expect(read.json().snapshot).toMatchObject({
      schemaVersion: 2,
      capturedAt: iso(10),
      overdue: { caseStableIds: [uuid(1), uuid(2)] }
    });
    await app.close();
  });

  it("upgrades to v2 details and refuses a later v1 contract downgrade", async () => {
    const app = appWithStore();
    const newerV1 = dashboardSnapshot({ capturedAt: iso(55) });
    const olderV2 = dashboardSnapshotV2({ capturedAt: iso(10) });
    const latestV1 = dashboardSnapshot({ capturedAt: iso(60) });

    const savedV1 = await app.inject({
      method: "PUT",
      url: "/v1/sync/iphone-dashboard",
      headers: operatorHeaders,
      payload: newerV1
    });
    const upgraded = await app.inject({
      method: "PUT",
      url: "/v1/sync/iphone-dashboard",
      headers: operatorHeaders,
      payload: olderV2
    });
    const downgradeAttempt = await app.inject({
      method: "PUT",
      url: "/v1/sync/iphone-dashboard",
      headers: operatorHeaders,
      payload: latestV1
    });

    expect(savedV1.json().snapshot.schemaVersion).toBe(1);
    expect(upgraded.json().snapshot).toMatchObject({ schemaVersion: 2, capturedAt: iso(10) });
    expect(downgradeAttempt.json().snapshot).toMatchObject({ schemaVersion: 2, capturedAt: iso(10) });
    await app.close();
  });

  it("keeps the newest iPhone dashboard snapshot when an older upload arrives later", async () => {
    const app = appWithStore();
    const newerSnapshot = dashboardSnapshot({
      capturedAt: iso(55),
      counts: {
        ...dashboardSnapshot().counts,
        patients: 456,
        casesOpen: 71,
        reports: 7
      }
    });
    const olderSnapshot = dashboardSnapshot({
      capturedAt: iso(10),
      counts: {
        ...dashboardSnapshot().counts,
        patients: 1,
        casesOpen: 1,
        reports: 1
      }
    });

    const savedNewer = await app.inject({
      method: "PUT",
      url: "/v1/sync/iphone-dashboard",
      headers: operatorHeaders,
      payload: newerSnapshot
    });
    const attemptedOlder = await app.inject({
      method: "PUT",
      url: "/v1/sync/iphone-dashboard",
      headers: operatorHeaders,
      payload: olderSnapshot
    });
    const read = await app.inject({
      method: "GET",
      url: "/v1/sync/iphone-dashboard",
      headers: viewerHeaders
    });

    expect(savedNewer.statusCode).toBe(200);
    expect(attemptedOlder.statusCode).toBe(200);
    expect(attemptedOlder.json().snapshot).toMatchObject({
      capturedAt: iso(55),
      counts: {
        patients: 456,
        casesOpen: 71,
        reports: 7
      }
    });
    expect(read.json().snapshot).toMatchObject({
      capturedAt: iso(55),
      counts: {
        patients: 456,
        casesOpen: 71,
        reports: 7
      }
    });
    await app.close();
  });

  // capturedAt keeps the Zod 3.25.76 datetime({ offset: true }) acceptance set across the zod 4 upgrade.
  it("accepts and rejects iPhone dashboard capturedAt exactly as Zod 3.25.76 datetime({ offset: true }) did", async () => {
    const app = appWithStore();
    try {
      for (const [label, capturedAt] of zod3AcceptedOffsetDatetimes) {
        for (const payload of [dashboardSnapshot({ capturedAt }), dashboardSnapshotV2({ capturedAt })]) {
          const response = await app.inject({ method: "PUT", url: "/v1/sync/iphone-dashboard", headers: operatorHeaders, payload });
          expect(response.statusCode, label).toBe(200);
        }
      }
      for (const [label, capturedAt] of zod3RejectedOffsetDatetimes) {
        for (const payload of [dashboardSnapshot({ capturedAt }), dashboardSnapshotV2({ capturedAt })]) {
          const response = await app.inject({ method: "PUT", url: "/v1/sync/iphone-dashboard", headers: operatorHeaders, payload });
          expect(response.statusCode, label).toBe(400);
          expect(response.json(), label).toEqual({ error: "validation_failed" });
        }
      }
    } finally {
      await app.close();
    }
  });

  it("rejects unsafe iPhone dashboard snapshots without echoing payload values", async () => {
    const app = appWithStore();
    const oversizedDeviceId = "iphone-dashboard-device-id-that-should-not-be-echoed".repeat(8);

    const response = await app.inject({
      method: "PUT",
      url: "/v1/sync/iphone-dashboard",
      headers: operatorHeaders,
      payload: dashboardSnapshot({
        deviceId: oversizedDeviceId,
        counts: {
          ...dashboardSnapshot().counts,
          casesOpen: -1
        }
      })
    });

    expect(response.statusCode).toBe(400);
    expect(response.json()).toEqual({ error: "validation_failed" });
    expect(response.body).not.toContain(oversizedDeviceId);
    await app.close();
  });
});

class ConcurrentWriteBeforeArchiveStore extends MemoryCaseStore {
  private interleaved = false;

  override async applyCaseArchiveTransition(transition: CaseArchiveTransition): Promise<CDLCaseSyncEnvelope | null> {
    if (!this.interleaved) {
      this.interleaved = true;
      const current = (await this.getCase(transition.stableId))!;
      await this.saveCase(
        {
          ...current,
          record: { ...current.record, status: "rework" },
          sync: { ...current.sync, syncVersion: current.sync.syncVersion + 1, baseSyncVersion: current.sync.syncVersion }
        },
        { expectedSyncVersion: current.sync.syncVersion }
      );
    }
    return super.applyCaseArchiveTransition(transition);
  }
}

/**
 * Forces two overlapping pushes to both read the active case before either archives it: the first
 * `readers` getCase calls for the gated case wait until all of them have arrived.
 */
class OverlappingReadStore extends MemoryCaseStore {
  private waiting: Array<() => void> = [];
  private remaining: number;

  constructor(seed: CDLCaseSyncEnvelope[], private readonly gatedId: string, readers = 2) {
    super(seed);
    this.remaining = readers;
  }

  override async getCase(stableId: string): Promise<CDLCaseSyncEnvelope | null> {
    const snapshot = await super.getCase(stableId);
    if (stableId === this.gatedId && this.remaining > 0) {
      this.remaining -= 1;
      if (this.remaining > 0) {
        await new Promise<void>((resolve) => this.waiting.push(resolve));
      } else {
        for (const release of this.waiting.splice(0)) release();
      }
    }
    return snapshot;
  }
}

/** Runs an identical archive transition (the overlapping request winning) just before this one. */
class IdenticalArchiveWinsFirstStore extends MemoryCaseStore {
  private interleaved = false;

  override async applyCaseArchiveTransition(transition: CaseArchiveTransition): Promise<CDLCaseSyncEnvelope | null> {
    if (!this.interleaved) {
      this.interleaved = true;
      const winner = await super.applyCaseArchiveTransition({
        ...transition,
        audit: { ...transition.audit, id: "00000000-0000-4000-8000-00000000a1a1" }
      });
      expect(winner).not.toBeNull();
    }
    return super.applyCaseArchiveTransition(transition);
  }
}

/** A concurrent edit and then a web archive of that newer version land before the phone's archive. */
class ConcurrentArchiveBeforePhoneStore extends MemoryCaseStore {
  private interleaved = false;

  override async applyCaseArchiveTransition(transition: CaseArchiveTransition): Promise<CDLCaseSyncEnvelope | null> {
    if (!this.interleaved) {
      this.interleaved = true;
      const current = (await this.getCase(transition.stableId))!;
      const edited = await this.saveCase(
        {
          ...current,
          record: { ...current.record, status: "rework" },
          sync: { ...current.sync, syncVersion: current.sync.syncVersion + 1, baseSyncVersion: current.sync.syncVersion }
        },
        { expectedSyncVersion: current.sync.syncVersion }
      );
      const webArchived = await super.applyCaseArchiveTransition({
        ...transition,
        expectedSyncVersion: edited!.sync.syncVersion,
        updateSource: "web",
        sourceDeviceId: null,
        audit: {
          ...transition.audit,
          id: "00000000-0000-4000-8000-00000000a2a2",
          action: "soft_delete",
          role: "admin",
          sourceClient: "web"
        }
      });
      expect(webArchived!.sync.baseSyncVersion).toBe(2);
    }
    return super.applyCaseArchiveTransition(transition);
  }
}

/**
 * Every audit row (generic writes and archive transitions) gets the same server timestamp, and each
 * later row a lower id, so an earlier write's row wins a timestamp-then-id ordering over the
 * archive that followed it (the same-millisecond tie a real server can produce).
 */
class TiedAuditClockStore extends MemoryCaseStore {
  static readonly tiedAt = iso(50);
  private nextId = 0xfff;

  private tiedId(): string {
    return `00000000-0000-4000-8000-${(this.nextId--).toString(16).padStart(12, "0")}`;
  }

  override async addAuditEvent(event: AuditEvent): Promise<void> {
    return super.addAuditEvent({ ...event, id: this.tiedId(), timestamp: TiedAuditClockStore.tiedAt });
  }

  override async applyCaseArchiveTransition(transition: CaseArchiveTransition): Promise<CDLCaseSyncEnvelope | null> {
    const tiedAt = TiedAuditClockStore.tiedAt;
    return super.applyCaseArchiveTransition({ ...transition, timestamp: tiedAt, audit: { ...transition.audit, id: this.tiedId(), timestamp: tiedAt } });
  }
}

/**
 * A real web admin archive (DELETE /v1/cdl-cases/:id through CDLCaseService.softDeleteCase) of the
 * same version commits after the phone read version 1 and before the phone's conditional write.
 */
class WebAdminArchiveBeforePhoneStore extends MemoryCaseStore {
  private interleaved = false;

  override async applyCaseArchiveTransition(transition: CaseArchiveTransition): Promise<CDLCaseSyncEnvelope | null> {
    if (!this.interleaved && transition.audit.action === "iphone_sync_archive") {
      this.interleaved = true;
      const webArchived = await new CDLCaseService(this).softDeleteCase(transition.stableId, {
        id: "synthetic-admin",
        role: "admin",
        authMode: "dev"
      });
      expect(webArchived.sync).toMatchObject({ baseSyncVersion: transition.expectedSyncVersion, updateSource: "web" });
    }
    return super.applyCaseArchiveTransition(transition);
  }
}

describe("iPhone CDL case archive transition", () => {
  async function push(app: ReturnType<typeof appWithStore>, change: Record<string, unknown>, headers = adminHeaders) {
    return app.inject({ method: "POST", url: "/v1/sync/cdl-cases/push", headers, payload: pushBody(change) });
  }

  async function pull(app: ReturnType<typeof appWithStore>, stableIds?: string[]) {
    const response = await app.inject({
      method: "POST",
      url: "/v1/sync/cdl-cases/pull",
      headers: viewerHeaders,
      payload: stableIds ? { clientId: "iphone-test-device", stableIds } : { clientId: "iphone-test-device" }
    });
    return response.json();
  }

  function caseHistory(store: MemoryCaseStore, stableId: string) {
    return store.listAuditEvents(stableId);
  }

  it("writes exactly one iphone_sync_archive history entry per accepted phone archive", async () => {
    const store = new MemoryCaseStore([envelope(1), envelope(2)]);
    const app = appWithStore(store);

    const firstArchive = await push(app, archiveChange(envelope(1), 1));
    const byAdmin = await push(app, archiveChange(envelope(2), 1), adminHeaders);

    expect(firstArchive.json().accepted[0]).toMatchObject({ stableId: uuid(1), status: "archived", syncVersion: 2 });
    expect(byAdmin.json().accepted[0]).toMatchObject({ stableId: uuid(2), status: "archived", syncVersion: 2 });
    const tombstone = firstArchive.json().accepted[0].tombstone;
    expect(await caseHistory(store, uuid(1))).toEqual([
      expect.objectContaining({
        action: "iphone_sync_archive",
        actorId: "synthetic-admin",
        role: "admin",
        sourceClient: "iphone-sync",
        timestamp: tombstone.updatedAt,
        changedFields: ["deletedAt", "baseSyncVersion:1", "syncVersion:2", "clientId:iphone-test-device"]
      })
    ]);
    expect(tombstone.deletedAt).toBe(tombstone.updatedAt);
    expect(await caseHistory(store, uuid(2))).toEqual([
      expect.objectContaining({ action: "iphone_sync_archive", actorId: "synthetic-admin", role: "admin" })
    ]);
    expect((await store.getCase(uuid(1)))!.sync).toMatchObject({
      updateSource: "iphone",
      sourceDeviceId: "iphone-test-device",
      updatedByUserId: "synthetic-admin"
    });
    await app.close();
  });

  it("treats a retried phone archive as unchanged and writes no additional history", async () => {
    const store = new MemoryCaseStore([envelope(1)]);
    const app = appWithStore(store);

    const first = await push(app, archiveChange(envelope(1), 1));
    const retry = await push(app, archiveChange(envelope(1), 1));

    expect(first.json().accepted[0].status).toBe("archived");
    expect(retry.json().accepted[0]).toMatchObject({ status: "unchanged", syncVersion: 2 });
    expect(retry.json().accepted[0].tombstone).toEqual(first.json().accepted[0].tombstone);
    expect((await caseHistory(store, uuid(1))).map((event) => event.action)).toEqual(["iphone_sync_archive"]);
    await app.close();
  });

  it("reports overlapping identical phone archives as one archived and one unchanged, with no conflict", async () => {
    const store = new OverlappingReadStore([envelope(1)], uuid(1));
    const app = appWithStore(store);

    const responses = await Promise.all([push(app, archiveChange(envelope(1), 1)), push(app, archiveChange(envelope(1), 1))]);

    const results = responses.map((response) => response.json());
    for (const result of results) {
      expect(result.conflicts).toEqual([]);
      expect(result.rejected).toEqual([]);
      expect(result.accepted).toHaveLength(1);
    }
    const accepted = results.map((result) => result.accepted[0]);
    expect(accepted.map((change) => change.status).sort()).toEqual(["archived", "unchanged"]);
    expect(accepted.every((change) => change.syncVersion === 2)).toBe(true);
    expect(accepted[0].tombstone).toEqual(accepted[1].tombstone);
    expect((await store.getCase(uuid(1)))!.sync).toMatchObject({ syncVersion: 2, baseSyncVersion: 1 });
    expect((await caseHistory(store, uuid(1))).map((event) => event.action)).toEqual(["iphone_sync_archive"]);
    const pushAudit = (await store.listAuditEvents()).filter((event) => event.action === "iphone_sync_push");
    expect(pushAudit).toHaveLength(2);
    expect(pushAudit.every((event) => event.changedFields.includes("conflicts:0"))).toBe(true);
    expect((await store.listAuditEvents()).filter((event) => event.action === "iphone_sync_conflict")).toEqual([]);
    await app.close();
  });

  it("reports unchanged when an identical archive wins the version-checked update first", async () => {
    const store = new IdenticalArchiveWinsFirstStore([envelope(1)]);
    const app = appWithStore(store);

    const response = await push(app, archiveChange(envelope(1), 1));

    expect(response.json().conflicts).toEqual([]);
    expect(response.json().accepted).toEqual([
      expect.objectContaining({ stableId: uuid(1), operation: "archive", status: "unchanged", syncVersion: 2 })
    ]);
    expect((await caseHistory(store, uuid(1))).map((event) => event.action)).toEqual(["iphone_sync_archive"]);
    await app.close();
  });

  it("still reports a conflict when a different archive (another base version) won the update", async () => {
    const store = new ConcurrentArchiveBeforePhoneStore([envelope(1)]);
    const app = appWithStore(store);

    const response = await push(app, archiveChange(envelope(1), 1));

    expect(response.json().accepted).toEqual([]);
    expect(response.json().conflicts[0]).toMatchObject({ stableId: uuid(1), operation: "archive", reason: "backend_deleted" });
    expect((await caseHistory(store, uuid(1))).map((event) => event.action).sort()).toEqual([
      "iphone_sync_conflict",
      "soft_delete"
    ]);
    await app.close();
  });

  it("reports a conflict, not unchanged, when a web admin archive commits between the phone's read and its write", async () => {
    const store = new WebAdminArchiveBeforePhoneStore([envelope(1)]);
    const app = appWithStore(store);

    const response = await push(app, archiveChange(envelope(1), 1));

    expect(response.statusCode).toBe(200);
    expect(response.json().accepted).toEqual([]);
    expect(response.json().conflicts).toEqual([
      expect.objectContaining({ stableId: uuid(1), operation: "archive", reason: "backend_deleted", serverSyncVersion: 2, clientBaseSyncVersion: 1 })
    ]);
    expect((await store.getCase(uuid(1)))!.sync).toMatchObject({ syncVersion: 2, baseSyncVersion: 1, updateSource: "web", updatedByUserId: "synthetic-admin" });
    expect((await caseHistory(store, uuid(1))).map((event) => event.action).sort()).toEqual(["iphone_sync_conflict", "soft_delete"]);
    await app.close();
  });

  it("reports a conflict when the phone pushes an archive of a version a web admin already archived", async () => {
    const store = new MemoryCaseStore([envelope(1)]);
    const app = appWithStore(store);

    const webArchive = await app.inject({ method: "DELETE", url: `/v1/cdl-cases/${uuid(1)}`, headers: adminHeaders });
    const response = await push(app, archiveChange(envelope(1), 1));

    expect(webArchive.statusCode).toBe(200);
    expect(response.json().accepted).toEqual([]);
    expect(response.json().conflicts).toEqual([
      expect.objectContaining({ stableId: uuid(1), operation: "archive", reason: "backend_deleted" })
    ]);
    expect((await caseHistory(store, uuid(1))).map((event) => event.action).sort()).toEqual(["iphone_sync_conflict", "soft_delete"]);
    await app.close();
  });

  it("reports a conflict for a second phone client whose overlapping archive of the same version lost", async () => {
    const store = new OverlappingReadStore([envelope(1)], uuid(1));
    const app = appWithStore(store);
    const fromClient = (clientId: string) =>
      app.inject({
        method: "POST",
        url: "/v1/sync/cdl-cases/push",
        headers: adminHeaders,
        payload: { clientId, changes: [archiveChange(envelope(1), 1)] }
      });

    const results = (await Promise.all([fromClient("iphone-test-device"), fromClient("iphone-other-device")])).map((response) =>
      response.json()
    );

    expect(results.flatMap((result) => result.accepted.map((change: { status: string }) => change.status))).toEqual(["archived"]);
    expect(results.flatMap((result) => result.conflicts)).toEqual([
      expect.objectContaining({ stableId: uuid(1), operation: "archive", reason: "backend_deleted" })
    ]);
    const winner = results.findIndex((result) => result.accepted.length === 1);
    expect((await store.getCase(uuid(1)))!.sync.sourceDeviceId).toBe(winner === 0 ? "iphone-test-device" : "iphone-other-device");
    expect((await caseHistory(store, uuid(1))).map((event) => event.action).sort()).toEqual(["iphone_sync_archive", "iphone_sync_conflict"]);
    await app.close();
  });

  it("reports a conflict when another phone client already archived the same base version", async () => {
    const store = new MemoryCaseStore([envelope(1)]);
    const app = appWithStore(store);

    const first = await push(app, archiveChange(envelope(1), 1));
    const other = await app.inject({
      method: "POST",
      url: "/v1/sync/cdl-cases/push",
      headers: adminHeaders,
      payload: { clientId: "iphone-other-device", changes: [archiveChange(envelope(1), 1)] }
    });

    expect(first.json().accepted[0].status).toBe("archived");
    expect(other.json().accepted).toEqual([]);
    expect(other.json().conflicts).toEqual([expect.objectContaining({ stableId: uuid(1), reason: "backend_deleted" })]);
    expect((await caseHistory(store, uuid(1))).map((event) => event.action).sort()).toEqual(["iphone_sync_archive", "iphone_sync_conflict"]);
    // The other client's rejected attempt changed nothing, so the first client's retry is still its own archive.
    const retry = await push(app, archiveChange(envelope(1), 1));
    expect(retry.json().conflicts).toEqual([]);
    expect(retry.json().accepted).toEqual([expect.objectContaining({ stableId: uuid(1), status: "unchanged", syncVersion: 2 })]);
    expect((await caseHistory(store, uuid(1))).map((event) => event.action).sort()).toEqual(["iphone_sync_archive", "iphone_sync_conflict"]);
    await app.close();
  });

  it("reports a conflict when the same phone client archives again as a different actor", async () => {
    const store = new MemoryCaseStore([envelope(1)]);
    const app = appWithStore(store);

    const first = await push(app, archiveChange(envelope(1), 1));
    const asOtherAdmin = await push(app, archiveChange(envelope(1), 1), { ...adminHeaders, "x-dev-user": "synthetic-other-admin" });

    expect(first.json().accepted[0].status).toBe("archived");
    expect(asOtherAdmin.json().accepted).toEqual([]);
    expect(asOtherAdmin.json().conflicts).toEqual([expect.objectContaining({ stableId: uuid(1), reason: "backend_deleted" })]);
    expect((await caseHistory(store, uuid(1))).map((event) => event.action).sort()).toEqual(["iphone_sync_archive", "iphone_sync_conflict"]);
    await app.close();
  });

  it("reports a conflict, not unchanged, when a legacy batch edit of the archived case lands before the phone archives that version", async () => {
    const store = new MemoryCaseStore([envelope(1)]);
    const app = appWithStore(store);

    const archived = await push(app, archiveChange(envelope(1), 1));
    expect(archived.json().accepted[0]).toMatchObject({ status: "archived", syncVersion: 2 });
    // The legacy batch writer accepts the archived envelope as-is (its phone sync metadata and
    // updatedAt included), carries the archive forward, and advances the version.
    const tombstoneCase = (await store.getCase(uuid(1)))!;
    const batch = await app.inject({
      method: "POST",
      url: "/v1/sync/cdl-cases/batch",
      headers: adminHeaders,
      payload: { cases: [{ ...tombstoneCase, record: { ...tombstoneCase.record, priority: "urgent" }, sync: { ...tombstoneCase.sync, baseSyncVersion: 2 } }] }
    });
    expect(batch.json().accepted).toHaveLength(1);
    const edited = (await store.getCase(uuid(1)))!;
    expect(edited.record.priority).toBe("urgent");
    expect(edited.sync).toMatchObject({
      syncVersion: 3,
      baseSyncVersion: 2,
      deletedAt: tombstoneCase.sync.deletedAt,
      updatedAt: tombstoneCase.sync.updatedAt,
      updateSource: "iphone",
      sourceDeviceId: "iphone-test-device",
      updatedByUserId: "synthetic-admin"
    });

    const response = await push(app, archiveChange(edited, 2));

    expect(response.json().accepted).toEqual([]);
    expect(response.json().conflicts).toEqual([
      expect.objectContaining({ stableId: uuid(1), operation: "archive", reason: "backend_deleted", serverSyncVersion: 3, clientBaseSyncVersion: 2 })
    ]);
    expect((await store.getCase(uuid(1)))!.sync.syncVersion).toBe(3);
    expect((await caseHistory(store, uuid(1))).map((event) => event.action).sort()).toEqual([
      "batch_update",
      "iphone_sync_archive",
      "iphone_sync_conflict"
    ]);
    await app.close();
  });

  describe("an identical archive retry whose archive row ties an earlier write's audit timestamp", () => {
    /** Every case history row shares one timestamp, and the archive row is not the highest id. */
    async function expectTiedBehindEarlierRow(store: MemoryCaseStore, earlierAction: string, archivedVersion: number) {
      const history = await caseHistory(store, uuid(1));
      expect(new Set(history.map((event) => event.timestamp))).toEqual(new Set([TiedAuditClockStore.tiedAt]));
      const archive = history.find((event) => event.action === "iphone_sync_archive" && event.changedFields.includes(`syncVersion:${archivedVersion}`))!;
      const earlier = history.find((event) => event.action === earlierAction)!;
      expect(earlier.id > archive.id).toBe(true);
    }

    it("stays unchanged after an upsert and archive in one push", async () => {
      const store = new TiedAuditClockStore([envelope(1)]);
      const app = appWithStore(store);
      const edited = envelope(1, { record: { ...envelope(1).record, priority: "urgent" } });

      const first = await app.inject({
        method: "POST",
        url: "/v1/sync/cdl-cases/push",
        headers: adminHeaders,
        payload: { clientId: "iphone-test-device", changes: [upsertChange(edited, 1), archiveChange(edited, 2)] }
      });
      expect(first.json().accepted).toEqual([
        expect.objectContaining({ operation: "upsert", status: "updated", syncVersion: 2 }),
        expect.objectContaining({ operation: "archive", status: "archived", syncVersion: 3 })
      ]);
      await expectTiedBehindEarlierRow(store, "update", 3);

      const retry = await push(app, archiveChange(edited, 2));

      expect(retry.json().conflicts).toEqual([]);
      expect(retry.json().accepted).toEqual([expect.objectContaining({ stableId: uuid(1), status: "unchanged", syncVersion: 3 })]);
      expect((await caseHistory(store, uuid(1))).map((event) => event.action).sort()).toEqual(["iphone_sync_archive", "update"]);
      await app.close();
    });

    it("stays unchanged after an archive, an admin unarchive and a second archive", async () => {
      const store = new TiedAuditClockStore([envelope(1)]);
      const app = appWithStore(store);

      expect((await push(app, archiveChange(envelope(1), 1))).json().accepted[0]).toMatchObject({ status: "archived", syncVersion: 2 });
      const restored = await app.inject({ method: "POST", url: `/v1/cdl-cases/${uuid(1)}/unarchive`, headers: adminHeaders, payload: { baseSyncVersion: 2 } });
      expect(restored.statusCode).toBe(200);
      expect((await push(app, archiveChange(envelope(1), 3))).json().accepted[0]).toMatchObject({ status: "archived", syncVersion: 4 });
      await expectTiedBehindEarlierRow(store, "soft_restore", 4);

      const retry = await push(app, archiveChange(envelope(1), 3));

      expect(retry.json().conflicts).toEqual([]);
      expect(retry.json().accepted).toEqual([expect.objectContaining({ stableId: uuid(1), status: "unchanged", syncVersion: 4 })]);
      // The first archive's row (base 1) does not stand in for the second (base 3), whichever sorts first.
      const stale = await push(app, archiveChange(envelope(1), 1));
      expect(stale.json().accepted).toEqual([]);
      expect((await caseHistory(store, uuid(1))).map((event) => event.action).sort()).toEqual([
        "iphone_sync_archive",
        "iphone_sync_archive",
        "iphone_sync_conflict",
        "soft_restore"
      ]);
      await app.close();
    });
  });

  describe("legacy (pre-043) iphone_sync_archive history rows", () => {
    const archivedAt = iso(40);
    const operatorActor = "synthetic-operator";

    /** A case archived from base 1 to version 2 before this release; history rows are added by the caller. */
    function legacyArchivedStore(sync: Partial<CDLCaseSyncEnvelope["sync"]>) {
      const store = new MemoryCaseStore([
        envelope(1, {
          sync: {
            ...envelope(1).sync,
            syncVersion: 2,
            baseSyncVersion: 1,
            updatedAt: archivedAt,
            deletedAt: archivedAt,
            updatedByUserId: operatorActor,
            ...sync
          }
        })
      ]);
      const legacyRow = (id: string, action: "soft_delete" | "iphone_sync_archive", sourceClient: string, changedFields: string[]) =>
        store.addAuditEvent({ id, actorId: operatorActor, role: "operator", action, recordId: uuid(1), sourceClient, timestamp: archivedAt, changedFields });
      return { store, legacyRow };
    }

    async function retryAgainst(store: MemoryCaseStore) {
      const app = appWithStore(store);
      const response = await push(app, archiveChange(envelope(1), 1));
      const history = (await caseHistory(store, uuid(1))).map((event) => event.action).sort();
      await app.close();
      return { body: response.json(), history };
    }

    it("treats a retry against a legacy row that never recorded the client as a conflict", async () => {
      // As deployed before 043: softDeleteCase persisted updateSource "web" and wrote soft_delete,
      // then the push wrote iphone_sync_archive with sourceClient "iphone-sync" and only deletedAt.
      const deployed = legacyArchivedStore({ updateSource: "web" });
      await deployed.legacyRow("00000000-0000-4000-8000-00000000c001", "soft_delete", "iphone-test-device", ["deletedAt"]);
      await deployed.legacyRow("00000000-0000-4000-8000-00000000c002", "iphone_sync_archive", "iphone-sync", ["deletedAt"]);
      // The same legacy history row, but case sync fields that look exactly like this phone's archive.
      const lookalike = legacyArchivedStore({ updateSource: "iphone", sourceDeviceId: "iphone-test-device" });
      await lookalike.legacyRow("00000000-0000-4000-8000-00000000c003", "iphone_sync_archive", "iphone-sync", ["deletedAt"]);

      for (const { store } of [deployed, lookalike]) {
        const { body, history } = await retryAgainst(store);
        expect(body.accepted).toEqual([]);
        expect(body.conflicts).toEqual([
          expect.objectContaining({ stableId: uuid(1), operation: "archive", reason: "backend_deleted", serverSyncVersion: 2, clientBaseSyncVersion: 1 })
        ]);
        expect(history).toContain("iphone_sync_conflict");
        expect((await store.getCase(uuid(1)))!.sync).toMatchObject({ syncVersion: 2, deletedAt: archivedAt });
      }
    });

    it("treats a retry against a row with the client but without the version details as a conflict", async () => {
      const withClient = legacyArchivedStore({ updateSource: "iphone", sourceDeviceId: "iphone-test-device" });
      await withClient.legacyRow("00000000-0000-4000-8000-00000000c004", "iphone_sync_archive", "iphone-sync", [
        "deletedAt",
        "clientId:iphone-test-device"
      ]);

      const { body, history } = await retryAgainst(withClient.store);

      expect(body.accepted).toEqual([]);
      expect(body.conflicts).toEqual([expect.objectContaining({ stableId: uuid(1), operation: "archive", reason: "backend_deleted" })]);
      expect(history).toEqual(["iphone_sync_archive", "iphone_sync_conflict"]);
    });
  });

  it("rejects a phone archive base version above Number.MAX_SAFE_INTEGER as invalid_change", async () => {
    const store = new MemoryCaseStore([envelope(1)]);
    const app = appWithStore(store);

    const aboveSafe = await push(app, archiveChange(envelope(1), 9_007_199_254_740_992));
    const largestSafe = await push(app, archiveChange(envelope(1), 9_007_199_254_740_991));

    expect(aboveSafe.json().rejected).toEqual([expect.objectContaining({ operation: "archive", error: "invalid_change" })]);
    expect(largestSafe.json().conflicts).toEqual([expect.objectContaining({ stableId: uuid(1), clientBaseSyncVersion: 9_007_199_254_740_991 })]);
    expect((await store.getCase(uuid(1)))!.sync).toMatchObject({ syncVersion: 1, deletedAt: null });
    await app.close();
  });

  it("reports a stale phone archive as a conflict without archiving or auditing it", async () => {
    const current = envelope(1, { sync: { ...envelope(1).sync, syncVersion: 3, baseSyncVersion: 2, updatedAt: iso(30) } });
    const store = new MemoryCaseStore([current]);
    const app = appWithStore(store);

    const stale = await push(app, archiveChange(current, 2));

    expect(stale.json().accepted).toEqual([]);
    expect(stale.json().conflicts[0]).toMatchObject({ stableId: uuid(1), operation: "archive", serverSyncVersion: 3 });
    expect((await store.getCase(uuid(1)))!.sync).toMatchObject({ syncVersion: 3, deletedAt: null });
    expect((await caseHistory(store, uuid(1))).map((event) => event.action)).toEqual(["iphone_sync_conflict"]);
    await app.close();
  });

  it("never archives a newer version written after the phone's base was checked", async () => {
    const store = new ConcurrentWriteBeforeArchiveStore([envelope(1)]);
    const app = appWithStore(store);

    const response = await push(app, archiveChange(envelope(1), 1));

    expect(response.json().accepted).toEqual([]);
    expect(response.json().conflicts[0]).toMatchObject({
      stableId: uuid(1),
      operation: "archive",
      reason: "sync_version_mismatch",
      serverSyncVersion: 2,
      clientBaseSyncVersion: 1
    });
    const latest = await store.getCase(uuid(1));
    expect(latest!.sync).toMatchObject({ syncVersion: 2, deletedAt: null });
    expect(latest!.record.status).toBe("rework");
    expect((await caseHistory(store, uuid(1))).map((event) => event.action)).toEqual(["iphone_sync_conflict"]);
    await app.close();
  });

  it("emits a tombstone after archive and an active envelope after admin unarchive", async () => {
    const store = new MemoryCaseStore([envelope(1)]);
    const app = appWithStore(store);

    const archived = await push(app, archiveChange(envelope(1), 1));
    const afterArchive = await pull(app);
    expect(afterArchive.tombstones).toEqual([archived.json().accepted[0].tombstone]);
    expect(afterArchive.cases).toEqual([]);

    const forbidden = await app.inject({
      method: "POST",
      url: `/v1/cdl-cases/${uuid(1)}/unarchive`,
      headers: operatorHeaders,
      payload: { baseSyncVersion: 2 }
    });
    expect(forbidden.statusCode).toBe(403);
    const restored = await app.inject({
      method: "POST",
      url: `/v1/cdl-cases/${uuid(1)}/unarchive`,
      headers: adminHeaders,
      payload: { baseSyncVersion: 2 }
    });
    expect(restored.statusCode).toBe(200);

    const resumed = await app.inject({
      method: "POST",
      url: "/v1/sync/cdl-cases/pull",
      headers: viewerHeaders,
      payload: { clientId: "iphone-test-device", sinceCursor: afterArchive.nextCursor }
    });
    expect(resumed.json().tombstones).toEqual([]);
    expect(resumed.json().cases).toEqual([restored.json()]);
    expect(resumed.json().cases[0].sync).toMatchObject({ syncVersion: 3, deletedAt: null });
    const byId = await pull(app, [uuid(1)]);
    expect(byId.cases.map((item: CDLCaseSyncEnvelope) => item.sync.syncVersion)).toEqual([3]);
    expect(byId.tombstones).toEqual([]);
    expect((await caseHistory(store, uuid(1))).map((event) => event.action).sort()).toEqual([
      "iphone_sync_archive",
      "soft_restore"
    ]);

    const rearchived = await push(app, archiveChange(envelope(1), 3));
    expect(rearchived.json().accepted[0]).toMatchObject({ status: "archived", syncVersion: 4 });
    await app.close();
  });
});

describe("iPhone archive service-layer role check", () => {
  it("rejects a phone archive from a viewer even when the route guard is bypassed", async () => {
    const store = new MemoryCaseStore([envelope(1)]);
    const syncService = new CDLCaseSyncService(store, 100, 1_048_576);

    const result = await syncService.push(pushBody(archiveChange(envelope(1), 1)), {
      id: "synthetic-viewer",
      role: "viewer",
      authMode: "dev"
    });

    expect(result.accepted).toEqual([]);
    expect(result.rejected).toEqual([{ stableId: uuid(1), operation: "archive", error: "insufficient_role" }]);
    expect((await store.getCase(uuid(1)))!.sync.deletedAt).toBeNull();
    expect((await store.listAuditEvents(uuid(1))).map((event) => event.action)).toEqual([]);
  });
});

describe("iPhone upsert cannot change archive state", () => {
  it("ignores a deletedAt carried by an upsert and keeps the case active in pull", async () => {
    const store = new MemoryCaseStore([envelope(1)]);
    const app = appWithStore(store);
    const edited = envelope(1, {
      record: { ...envelope(1).record, status: "completed" },
      sync: { ...envelope(1).sync, baseSyncVersion: 1, deletedAt: iso(40), updatedAt: iso(40) }
    });

    const response = await app.inject({
      method: "POST",
      url: "/v1/sync/cdl-cases/push",
      headers: operatorHeaders,
      payload: pushBody(upsertChange(edited, 1))
    });
    const pulled = await app.inject({
      method: "POST",
      url: "/v1/sync/cdl-cases/pull",
      headers: viewerHeaders,
      payload: { clientId: "iphone-test-device" }
    });

    expect(response.json().accepted[0]).toMatchObject({ stableId: uuid(1), operation: "upsert", status: "updated", syncVersion: 2 });
    expect(response.json().accepted[0].case.sync.deletedAt).toBeNull();
    expect((await store.getCase(uuid(1)))!.sync).toMatchObject({ syncVersion: 2, deletedAt: null });
    expect(pulled.json().tombstones).toEqual([]);
    expect(pulled.json().cases.map((item: CDLCaseSyncEnvelope) => item.record.status)).toEqual(["completed"]);
    const history = await store.listAuditEvents(uuid(1));
    expect(history.map((event) => event.action)).toEqual(["update"]);
    expect(history[0].changedFields).toEqual(["status"]);
    await app.close();
  });

  // Preservation test: an upsert identical to the stored case except for deletedAt takes the
  // idempotent "unchanged" path, which never wrote anyway, so this held before the carry-forward
  // fix too. The fix itself is guarded by the upsert test above and the api/service tests.
  it("preserves: an upsert differing only by deletedAt stays an unchanged no-op and does not archive", async () => {
    const store = new MemoryCaseStore([envelope(1)]);
    const app = appWithStore(store);

    const response = await app.inject({
      method: "POST",
      url: "/v1/sync/cdl-cases/push",
      headers: adminHeaders,
      payload: pushBody(upsertChange(envelope(1, { sync: { ...envelope(1).sync, deletedAt: iso(40) } }), 0))
    });

    expect(response.json().accepted[0]).toMatchObject({ operation: "upsert", status: "unchanged", syncVersion: 1 });
    expect((await store.getCase(uuid(1)))!.sync.deletedAt).toBeNull();
    expect(await store.listAuditEvents(uuid(1))).toEqual([]);
    await app.close();
  });
});
