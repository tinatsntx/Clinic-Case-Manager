import { randomUUID } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { buildApp } from "../../src/app";
import { testConfig } from "../../src/config";
import { syntheticSeedCases } from "../../src/db/seedData";
import type { CaseStore } from "../../src/db/types";
import type { CDLCaseSyncEnvelope } from "../../src/types";

const roles = ["viewer", "operator", "admin"] as const;

function headers(role: typeof roles[number]) {
  return { "x-dev-role": role, "x-dev-user": `synthetic-archive-access-${role}` };
}

function syntheticCase(id: string, patientIdentifier: string): CDLCaseSyncEnvelope {
  const seed = syntheticSeedCases[0];
  return {
    ...seed,
    record: {
      ...seed.record,
      id,
      patientIdentifier,
      doctorCaseId: `SAMPLE-${patientIdentifier.slice(-4)}`,
      cdlFollowUpAfterDate: "2026-05-31T15:00:00.000Z",
      cdlPartialReturnRecords: ["Synthetic component return"]
    },
    sync: { ...seed.sync, stableId: id }
  };
}

function expectRedacted(marker: CDLCaseSyncEnvelope, archived: CDLCaseSyncEnvelope) {
  expect(marker.sync).toEqual({
    stableId: archived.sync.stableId,
    syncVersion: archived.sync.syncVersion,
    updatedAt: archived.sync.updatedAt,
    deletedAt: archived.sync.deletedAt,
    createdAt: "1970-01-01T00:00:00.000Z",
    lastSyncedAt: null,
    baseSyncVersion: null,
    updateSource: "web",
    sourceDeviceId: null,
    updatedByUserId: null,
    conflict: null
  });
  expect(marker.record).toEqual({
    id: archived.record.id,
    caseDate: "1970-01-01T00:00:00.000Z",
    direction: "Outgoing",
    status: "intake",
    providerName: "",
    patientIdentifier: "",
    caseType: "",
    priority: "routine",
    labName: "",
    doctorCaseId: null,
    digitalCase: null,
    deliveryMode: null,
    product: null,
    tooth: null,
    shade: null,
    shipDate: null,
    estimatedArrivalAtCdl: null,
    requestedReturnDate: null,
    nextWalkoverDate: null,
    sentToCdlAt: null,
    receivedFromCdlAt: null,
    completedAt: null,
    cdlLastStatusRequestSentAt: null,
    cdlFollowUpResponseSummary: null,
    cdlPromisedReturnDate: null,
    cdlFollowUpAfterDate: null,
    cdlFollowUpRecordedAt: null,
    needsReview: false
  });
  expect(marker.record).not.toHaveProperty("cdlPartialReturnRecords");
  expect(marker.record).not.toHaveProperty("attachments");
  expect(marker.record).not.toHaveProperty("photoRecords");
}

export function registerArchivedCaseAccessTests(createStore: (recordIds: string[]) => CaseStore) {
  describe("archived CDL case API access", () => {
    let app: ReturnType<typeof buildApp>;
    let store: CaseStore;
    let target: CDLCaseSyncEnvelope;
    let active: CDLCaseSyncEnvelope;
    let unknownId: string;

    beforeEach(async () => {
      target = syntheticCase(randomUUID(), "SYNTHETIC, S9111");
      active = syntheticCase(randomUUID(), "SAMPLE, S9112");
      unknownId = randomUUID();
      store = createStore([target.record.id, active.record.id, unknownId]);
      app = buildApp({
        config: testConfig({ iphoneBidirectionalSyncEnabled: true, caseProofPacketReadinessEnabled: true }),
        store
      });
      target = (await store.saveCase(target))!;
      active = (await store.saveCase(active))!;
    });

    afterEach(async () => app?.close());

    it("serves archived reads only to admins and distinguishes missing details", async () => {
      const archived = await archive();
      const listUrl = "/v1/archived-cdl-cases";
      const detailUrl = `${listUrl}/${archived.sync.stableId}`;
      const get = (url: string, role: typeof roles[number]) =>
        app.inject({ method: "GET", url, headers: headers(role) });

      for (const role of ["viewer", "operator"] as const) {
        for (const url of [listUrl, detailUrl, `${listUrl}/${unknownId}`]) {
          const response = await get(url, role);
          expect(response.statusCode).toBe(403);
          expect(response.json()).toEqual({ error: "insufficient_role" });
        }
      }

      const list = await get(listUrl, "admin");
      expect(list.statusCode).toBe(200);
      const listBody = list.json<{ data: CDLCaseSyncEnvelope[] }>();
      expect(listBody.data).toContainEqual(archived);
      expect(listBody.data.every(({ sync }) => sync.deletedAt !== null)).toBe(true);
      const detail = await get(detailUrl, "admin");
      expect(detail.statusCode).toBe(200);
      expect(detail.json()).toEqual(archived);
      for (const id of [active.sync.stableId, unknownId]) {
        const response = await get(`${listUrl}/${id}`, "admin");
        expect(response.statusCode).toBe(404);
        expect(response.json()).toEqual({ error: "archived_case_not_found" });
      }
      const activeRoute = await get(`/v1/cdl-cases/${archived.sync.stableId}`, "admin");
      expect(activeRoute.statusCode).toBe(404);
      expect(activeRoute.json()).toEqual({ error: "not_found", reason: "case_not_found" });
    });

    async function archive() {
      const response = await app.inject({
        method: "DELETE", url: `/v1/cdl-cases/${target.record.id}`, headers: headers("admin")
      });
      expect(response.statusCode).toBe(200);
      return response.json<CDLCaseSyncEnvelope>();
    }

    it("serves only an archive marker to non-admins while preserving the existing admin feed", async () => {
      const caseId = target.record.id;
      const archived = await archive();
      expect(archived.record.cdlPartialReturnRecords).toEqual(["Synthetic component return"]);
      for (const role of roles) {
        const roleHeaders = headers(role);
        const feed = await app.inject({ method: "GET", url: "/v1/sync/cdl-cases", headers: roleHeaders });
        expect(feed.statusCode).toBe(200);
        const rows = feed.json<{ data: CDLCaseSyncEnvelope[] }>().data;
        expect(rows.find(({ record }) => record.id === active.record.id)).toEqual(active);
        const legacyRecord = rows.find(({ record }) => record.id === caseId)!;
        if (role === "admin") {
          expect(legacyRecord).toEqual(archived);
        } else {
          expectRedacted(legacyRecord, archived);
        }

        const list = await app.inject({ method: "GET", url: "/v1/cdl-cases", headers: roleHeaders });
        expect(list.statusCode).toBe(200);
        expect(list.json().data).toContainEqual(active);
        expect(list.json().data).not.toContainEqual(expect.objectContaining({ record: archived.record }));
        const detail = await app.inject({ method: "GET", url: `/v1/cdl-cases/${caseId}`, headers: roleHeaders });
        expect(detail.statusCode).toBe(404);
        expect(detail.json()).toEqual({ error: "not_found", reason: "case_not_found" });
        const readiness = await app.inject({
          method: "GET", url: `/v1/caseproof/cases/${caseId}/readiness`, headers: roleHeaders
        });
        expect(readiness.statusCode).toBe(404);
        expect(readiness.json()).toEqual({ error: "not_found" });
        const activeReadiness = await app.inject({
          method: "GET", url: `/v1/caseproof/cases/${active.record.id}/readiness`, headers: roleHeaders
        });
        expect(activeReadiness.statusCode).toBe(200);

        const pull = await app.inject({
          method: "POST", url: "/v1/sync/cdl-cases/pull", headers: roleHeaders,
          payload: { clientId: "synthetic-archive-access", stableIds: [caseId, active.record.id] }
        });
        expect(pull.statusCode).toBe(200);
        expect(pull.json()).toMatchObject({ cases: [active], hasMore: false });
        expect(pull.json().tombstones).toEqual([{
          stableId: caseId,
          syncVersion: archived.sync.syncVersion,
          updatedAt: archived.sync.updatedAt,
          deletedAt: archived.sync.deletedAt
        }]);
      }
    });

    it("filters archived and unknown case history before applying the conflict list limit", async () => {
      const archivedId = target.record.id;
      const activeId = active.record.id;
      // Outrank pre-existing test conflicts, with the unknown case first and the archived case second.
      const later = Date.now() + 60_000;
      for (const [recordId, timestamp] of [[activeId, later], [archivedId, later + 1], [unknownId, later + 2]] as const) {
        await store.addAuditEvent({
          id: randomUUID(), recordId, timestamp: new Date(timestamp).toISOString(),
          actorId: "synthetic-conflict", role: "operator", action: "iphone_sync_conflict",
          sourceClient: "synthetic-phone", changedFields: ["status"]
        });
      }
      const archived = await archive();
      for (const role of roles) {
        const roleHeaders = headers(role);
        const detail = await app.inject({ method: "GET", url: `/v1/audit/cdl-cases/${archivedId}`, headers: roleHeaders });
        expect(detail.statusCode).toBe(200);
        expect(detail.json().data.map(({ action }: { action: string }) => action)).toEqual(
          role === "admin" ? ["iphone_sync_conflict", "soft_delete"] : []
        );
        const activeHistory = await app.inject({ method: "GET", url: `/v1/audit/cdl-cases/${activeId}`, headers: roleHeaders });
        expect(activeHistory.json().data).toEqual([expect.objectContaining({ recordId: activeId })]);
        const unknownHistory = await app.inject({ method: "GET", url: `/v1/audit/cdl-cases/${unknownId}`, headers: roleHeaders });
        expect(unknownHistory.statusCode).toBe(200);
        expect(unknownHistory.json().data).toEqual(
          role === "admin" ? [expect.objectContaining({ recordId: unknownId, action: "iphone_sync_conflict" })] : []
        );
        const expectedIds = role === "admin" ? [unknownId, archivedId] : [activeId];
        const recent = await app.inject({
          method: "GET", url: `/v1/audit/cdl-cases?limit=${expectedIds.length}`, headers: roleHeaders
        });
        expect(recent.statusCode).toBe(200);
        expect(recent.json().data.map(({ recordId }: { recordId: string }) => recordId)).toEqual(expectedIds);
      }
      const restored = await app.inject({
        method: "POST", url: `/v1/cdl-cases/${archivedId}/unarchive`, headers: headers("admin"),
        payload: { baseSyncVersion: archived.sync.syncVersion }
      });
      expect(restored.statusCode).toBe(200);
      const recent = await app.inject({ method: "GET", url: "/v1/audit/cdl-cases?limit=1", headers: headers("viewer") });
      expect(recent.json().data).toEqual([expect.objectContaining({ recordId: archivedId })]);
    });

    it("protects archived records from operator writes and redacts conflicts", async () => {
      const caseId = target.record.id;
      const archived = await archive();
      const attempted = {
        ...target,
        record: { ...target.record, status: "rework" },
        sync: { ...target.sync, baseSyncVersion: archived.sync.syncVersion }
      };
      const operator = headers("operator");
      for (const baseSyncVersion of [0, archived.sync.syncVersion]) {
        const create = await app.inject({
          method: "POST", url: "/v1/cdl-cases", headers: operator,
          payload: { ...attempted, sync: { ...attempted.sync, baseSyncVersion } }
        });
        expect(create.statusCode).toBe(409);
        const conflict = create.json();
        expect(conflict).toMatchObject({
          code: "sync_conflict", stableId: caseId, clientBaseSyncVersion: baseSyncVersion,
          serverSyncVersion: archived.sync.syncVersion, conflictingFields: ["deletedAt"]
        });
        expectRedacted(conflict.serverRecord, archived);
        expect(conflict.attemptedRecord).toEqual(conflict.serverRecord);
      }
      const edit = await app.inject({
        method: "PUT", url: `/v1/cdl-cases/${caseId}`, headers: operator, payload: attempted
      });
      expect(edit.statusCode).toBe(404);
      expect(edit.json()).toEqual({ error: "not_found" });
      for (const role of roles) {
        const batch = await app.inject({
          method: "POST", url: "/v1/sync/cdl-cases/batch", headers: headers(role),
          payload: { cases: [{ ...attempted, sync: { ...attempted.sync, baseSyncVersion: 1 } }] }
        });
        const push = await app.inject({
          method: "POST", url: "/v1/sync/cdl-cases/push", headers: headers(role),
          payload: {
            clientId: "synthetic-archive-access",
            changes: [{
              stableId: caseId, operation: "upsert", baseSyncVersion: archived.sync.syncVersion,
              clientUpdatedAt: attempted.sync.updatedAt, case: attempted
            }]
          }
        });
        if (role === "viewer") {
          expect([batch.statusCode, push.statusCode]).toEqual([403, 403]);
          continue;
        }
        expect([batch.statusCode, push.statusCode]).toEqual([200, 200]);
        expect(batch.json().accepted).toEqual([]);
        expect(push.json().accepted).toEqual([]);
        const [batchConflict] = batch.json().conflicts;
        const [pushConflict] = push.json().conflicts;
        expect(pushConflict.reason).toBe("backend_deleted");
        if (role === "admin") {
          expect(batchConflict.serverRecord).toEqual(archived);
          expect(pushConflict.serverRecord).toEqual(archived);
        } else {
          expectRedacted(batchConflict.serverRecord, archived);
          expect(batchConflict.attemptedRecord).toEqual(batchConflict.serverRecord);
          expectRedacted(pushConflict.serverRecord, archived);
          expect(pushConflict).not.toHaveProperty("attemptedRecord");
          expect(pushConflict.conflictingFields).toEqual(["deletedAt"]);
        }
      }
      const freshBatch = await app.inject({
        method: "POST", url: "/v1/sync/cdl-cases/batch", headers: operator, payload: { cases: [attempted] }
      });
      expect(freshBatch.json().accepted).toEqual([]);
      expectRedacted(freshBatch.json().conflicts[0].serverRecord, archived);
      expect(await store.getCase(caseId)).toEqual(archived);

      const pushArchive = (role: typeof roles[number]) => app.inject({
        method: "POST", url: "/v1/sync/cdl-cases/push", headers: headers(role),
        payload: {
          clientId: "synthetic-archive-access",
          changes: [{
            stableId: active.record.id, operation: "archive", baseSyncVersion: active.sync.syncVersion,
            clientUpdatedAt: active.sync.updatedAt
          }]
        }
      });
      expect((await pushArchive("viewer")).statusCode).toBe(403);
      expect((await pushArchive("operator")).json().rejected).toEqual([
        { stableId: active.record.id, operation: "archive", error: "insufficient_role" }
      ]);
      expect(await store.getCase(active.record.id)).toEqual(active);
      expect(await store.listAuditEvents(active.record.id)).toEqual([]);
      expect((await pushArchive("admin")).json().accepted).toEqual([
        expect.objectContaining({ stableId: active.record.id, status: "archived" })
      ]);
    });

    it("removes archived case IDs from overdue snapshot reads and operator write responses", async () => {
      const archived = await archive();
      const ids = [archived.record.id, active.record.id].sort();
      const snapshot = {
        source: "iphone_dashboard",
        schemaVersion: 2,
        capturedAt: new Date().toISOString(),
        counts: {
          patients: 2, openTasks: 0, dueTodayTasks: 0, casesOpen: 2, overdueCases: 2, reviewQueue: 0,
          inHouseLab: 0, overdueLab: 0, reports: 0, equipmentDue: 0, equipmentDueSoon: 0, assetDataMissing: 0
        },
        overdue: { policyVersion: "ios_cdl_turnaround_v1", timeZone: "America/Chicago", caseStableIds: ids }
      };
      const url = "/v1/sync/iphone-dashboard";
      const upload = await app.inject({ method: "PUT", url, headers: headers("operator"), payload: snapshot });
      expect(upload.statusCode).toBe(200);
      expect(upload.json().snapshot).toMatchObject({
        counts: { overdueCases: 1 }, overdue: { caseStableIds: [active.record.id] }
      });
      for (const role of roles) {
        const response = await app.inject({ method: "GET", url, headers: headers(role) });
        expect(response.statusCode).toBe(200);
        expect(response.json().snapshot).toMatchObject({
          counts: { overdueCases: role === "admin" ? 2 : 1 },
          overdue: { caseStableIds: role === "admin" ? ids : [active.record.id] }
        });
      }
    });
  });
}
