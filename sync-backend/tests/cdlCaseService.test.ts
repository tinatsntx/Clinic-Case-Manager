import { describe, expect, it } from "vitest";
import { CDLCaseService, ForbiddenError, NotFoundError, SyncConflictError } from "../src/services/cdlCaseService";
import { MemoryCaseStore } from "../src/db/memoryStore";
import type { Actor, AuditEvent, CDLCaseSyncEnvelope, Role } from "../src/types";

function uuid(number: number): string {
  return `00000000-0000-0000-0000-${number.toString().padStart(12, "0")}`;
}

function envelope(number: number, overrides: any = {}) {
  const id = uuid(number);
  const syncOverrides = overrides.sync ?? {};
  const recordOverrides = overrides.record ?? {};
  return {
    contractVersion: 1,
    recordType: "cdlCaseLog",
    record: {
      id,
      caseDate: "2026-05-29T12:00:00.000Z",
      direction: "outbound",
      status: "case_sent",
      providerName: "Synthetic Provider",
      patientIdentifier: `SYNTHETIC, S${number.toString().padStart(4, "0")}`,
      caseType: "crown",
      priority: "routine",
      labName: "Synthetic Lab",
      ...recordOverrides
    },
    sync: {
      stableId: id,
      syncVersion: 1,
      baseSyncVersion: 0,
      createdAt: "2026-05-29T12:00:00.000Z",
      updatedAt: "2026-05-29T12:00:00.000Z",
      deletedAt: null,
      updateSource: "web",
      updatedByUserId: "synthetic-system",
      ...syncOverrides
    }
  } as CDLCaseSyncEnvelope;
}

describe("CDLCaseService.batchSync", () => {
    it("handles creations, updates, and conflicts in a single batch", async () => {
        const store = new MemoryCaseStore();
        const service = new CDLCaseService(store);
        const actor = { id: "test-actor", role: "operator" as any };

        const currentEnv1 = envelope(1);
        await store.saveCase(currentEnv1);

        const currentEnv2 = envelope(2);
        await store.saveCase(currentEnv2);

        // creation
        const env3 = envelope(3);
        // clean update
        const env1Update = envelope(1, {
            sync: { baseSyncVersion: 1 },
            record: { caseType: "bridge" }
        });
        // conflict update
        const env2Conflict = envelope(2, {
            sync: { baseSyncVersion: 0 },
            record: { caseType: "implant" }
        });

        const result = await service.batchSync([env3, env1Update, env2Conflict], actor);

        expect(result.accepted).toHaveLength(2);
        expect(result.accepted.some(c => c.sync.stableId === uuid(3))).toBe(true);
        expect(result.accepted.some(c => c.sync.stableId === uuid(1))).toBe(true);

        expect(result.conflicts).toHaveLength(1);
        expect(result.conflicts[0].stableId).toBe(uuid(2));

        // Ensure store actually updated
        const updated1 = await store.getCase(uuid(1));
        expect(updated1!.record.caseType).toBe("bridge");
        expect(updated1!.sync.syncVersion).toBe(2);

        const updated2 = await store.getCase(uuid(2));
        expect(updated2!.record.caseType).toBe("crown"); // Should not have changed due to conflict
    });

    it("propagates non-conflict errors", async () => {
        const store = new MemoryCaseStore();
        const service = new CDLCaseService(store);
        const actor = { id: "test-actor", role: "operator" as any };

        // Mock store.getCase to throw an error for a specific ID
        const originalGetCase = store.getCase.bind(store);
        store.getCase = async (id: string) => {
            if (id === uuid(99)) {
                throw new Error("Database connection failed");
            }
            return originalGetCase(id);
        };

        const env = envelope(99);

        await expect(service.batchSync([env], actor)).rejects.toThrow("Database connection failed");
    });
});

class FailingAuditStore extends MemoryCaseStore {
  failAudit = true;

  protected override insertTransitionAuditEvent(event: AuditEvent): void {
    if (this.failAudit) {
      throw new Error("synthetic audit insert failure");
    }
    super.insertTransitionAuditEvent(event);
  }
}

function actorFor(role: Role): Actor {
  return { id: `synthetic-${role}`, role, authMode: "dev" };
}

async function archivedStore(): Promise<{ store: MemoryCaseStore; service: CDLCaseService; archived: CDLCaseSyncEnvelope }> {
  const store = new MemoryCaseStore([envelope(1)]);
  const service = new CDLCaseService(store);
  const archived = await service.softDeleteCase(uuid(1), actorFor("admin"));
  return { store, service, archived };
}

async function rejection(promise: Promise<unknown>): Promise<unknown> {
  try {
    await promise;
  } catch (error) {
    return error;
  }
  throw new Error("Expected the promise to reject.");
}

describe("CDLCaseService archive transitions", () => {
  it("enforces the archive role matrix in the service layer, not only at routes", async () => {
    const store = new MemoryCaseStore([envelope(1), envelope(2)]);
    const service = new CDLCaseService(store);

    for (const role of ["caseproof_tester", "viewer", "operator"] as const) {
      await expect(service.softDeleteCase(uuid(1), actorFor(role))).rejects.toBeInstanceOf(ForbiddenError);
      await expect(service.unarchiveCase(uuid(1), 1, actorFor(role))).rejects.toBeInstanceOf(ForbiddenError);
    }
    for (const role of ["caseproof_tester", "viewer", "operator"] as const) {
      await expect(service.archiveCaseFromIPhone(uuid(1), 1, actorFor(role), "iphone-test")).rejects.toBeInstanceOf(
        ForbiddenError
      );
    }
    expect((await store.getCase(uuid(1)))!.sync).toMatchObject({ syncVersion: 1, deletedAt: null });
    expect(await store.listAuditEvents()).toEqual([]);

    const byAdmin = await service.archiveCaseFromIPhone(uuid(2), 1, actorFor("admin"), "iphone-test");
    expect(byAdmin!.sync.deletedAt).toEqual(expect.any(String));
  });

  it("writes exactly one soft_delete event with the actor, role, server time, and deletedAt", async () => {
    const before = Date.now();
    const { store, archived } = await archivedStore();

    expect(archived.sync).toMatchObject({
      syncVersion: 2,
      baseSyncVersion: 1,
      updateSource: "web",
      updatedByUserId: "synthetic-admin"
    });
    expect(archived.sync.deletedAt).toBe(archived.sync.updatedAt);
    expect(Date.parse(archived.sync.updatedAt)).toBeGreaterThanOrEqual(before);
    const events = await store.listAuditEvents(uuid(1));
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({
      action: "soft_delete",
      actorId: "synthetic-admin",
      role: "admin",
      recordId: uuid(1),
      sourceClient: "web",
      timestamp: archived.sync.updatedAt,
      changedFields: ["deletedAt"]
    });
  });

  it("unarchives with a version-checked transition and one soft_restore event", async () => {
    const { store, service, archived } = await archivedStore();
    const before = Date.now();

    const restored = await service.unarchiveCase(uuid(1), archived.sync.syncVersion, actorFor("admin"));

    expect(restored.sync).toMatchObject({
      deletedAt: null,
      syncVersion: 3,
      baseSyncVersion: 2,
      updateSource: "web",
      updatedByUserId: "synthetic-admin"
    });
    expect(Date.parse(restored.sync.updatedAt)).toBeGreaterThanOrEqual(before);
    expect(restored.record).toEqual(archived.record);
    expect(await service.getCase(uuid(1))).toEqual(restored);
    const restores = (await store.listAuditEvents(uuid(1))).filter((event) => event.action === "soft_restore");
    expect(restores).toEqual([
      expect.objectContaining({
        actorId: "synthetic-admin",
        role: "admin",
        sourceClient: "web",
        timestamp: restored.sync.updatedAt,
        changedFields: ["deletedAt"]
      })
    ]);
  });

  it("rejects stale or already-applied unarchives with a conflict and zero additional events", async () => {
    const { store, service, archived } = await archivedStore();

    const stale = await rejection(service.unarchiveCase(uuid(1), 1, actorFor("admin")));
    expect(stale).toBeInstanceOf(SyncConflictError);
    expect((stale as SyncConflictError).response).toMatchObject({
      code: "sync_conflict",
      stableId: uuid(1),
      serverSyncVersion: 2,
      clientBaseSyncVersion: 1,
      conflictingFields: ["deletedAt"],
      resolutionRequired: true
    });
    expect((stale as SyncConflictError).response.serverRecord.sync.deletedAt).toBe(archived.sync.deletedAt);
    expect(await store.listAuditEvents(uuid(1))).toHaveLength(1);

    await service.unarchiveCase(uuid(1), 2, actorFor("admin"));
    const retry = await rejection(service.unarchiveCase(uuid(1), 2, actorFor("admin")));
    expect(retry).toBeInstanceOf(SyncConflictError);
    expect((retry as SyncConflictError).response.serverRecord.sync).toMatchObject({ syncVersion: 3, deletedAt: null });
    expect((await store.listAuditEvents(uuid(1))).map((event) => event.action).sort()).toEqual([
      "soft_delete",
      "soft_restore"
    ]);
  });

  it("rejects a stale unarchive against the loaded case without calling the transition", async () => {
    const { store, service, archived } = await archivedStore();
    const transitions: number[] = [];
    const original = store.applyCaseArchiveTransition.bind(store);
    store.applyCaseArchiveTransition = async (transition) => {
      transitions.push(transition.expectedSyncVersion);
      return original(transition);
    };

    for (const staleVersion of [1, 3, 2_147_483_647, 2_147_483_648, Number.MAX_SAFE_INTEGER]) {
      const stale = await rejection(service.unarchiveCase(uuid(1), staleVersion, actorFor("admin")));
      expect(stale).toBeInstanceOf(SyncConflictError);
      expect((stale as SyncConflictError).response).toMatchObject({
        code: "sync_conflict",
        serverSyncVersion: archived.sync.syncVersion,
        clientBaseSyncVersion: staleVersion,
        conflictingFields: ["deletedAt"]
      });
      expect((stale as SyncConflictError).response.attemptedRecord.sync).toMatchObject({ baseSyncVersion: staleVersion, deletedAt: null });
    }
    expect(transitions).toEqual([]);
    expect((await store.listAuditEvents(uuid(1))).map((event) => event.action)).toEqual(["soft_delete"]);

    // A matching version still goes through the version-checked transition.
    await service.unarchiveCase(uuid(1), archived.sync.syncVersion, actorFor("admin"));
    expect(transitions).toEqual([archived.sync.syncVersion]);
  });

  it("refuses to unarchive an active case and reports a missing case as not found", async () => {
    const store = new MemoryCaseStore([envelope(1)]);
    const service = new CDLCaseService(store);

    const active = await rejection(service.unarchiveCase(uuid(1), 1, actorFor("admin")));
    expect(active).toBeInstanceOf(SyncConflictError);
    expect((active as SyncConflictError).response.conflictingFields).toEqual(["deletedAt"]);
    await expect(service.unarchiveCase(uuid(9), 1, actorFor("admin"))).rejects.toBeInstanceOf(NotFoundError);
    expect((await store.getCase(uuid(1)))!.sync.syncVersion).toBe(1);
    expect(await store.listAuditEvents()).toEqual([]);
  });

  it("archives only the iPhone's checked base version and writes nothing when it is stale", async () => {
    const store = new MemoryCaseStore([envelope(1, { sync: { syncVersion: 4, baseSyncVersion: 3 } })]);
    const service = new CDLCaseService(store);

    expect(await service.archiveCaseFromIPhone(uuid(1), 3, actorFor("admin"), "iphone-test")).toBeNull();
    expect((await store.getCase(uuid(1)))!.sync).toMatchObject({ syncVersion: 4, deletedAt: null });
    expect(await store.listAuditEvents()).toEqual([]);

    const archived = await service.archiveCaseFromIPhone(uuid(1), 4, actorFor("admin"), "iphone-test");
    expect(archived!.sync).toMatchObject({
      syncVersion: 5,
      baseSyncVersion: 4,
      updateSource: "iphone",
      sourceDeviceId: "iphone-test"
    });
    expect(await store.listAuditEvents(uuid(1))).toEqual([
      expect.objectContaining({
        action: "iphone_sync_archive",
        actorId: "synthetic-admin",
        role: "admin",
        sourceClient: "iphone-sync",
        timestamp: archived!.sync.updatedAt,
        changedFields: ["deletedAt", "baseSyncVersion:4", "syncVersion:5", "clientId:iphone-test"]
      })
    ]);
    expect(await service.archiveCaseFromIPhone(uuid(1), 4, actorFor("admin"), "iphone-test")).toBeNull();
    expect(await store.listAuditEvents(uuid(1))).toHaveLength(1);
  });

  it("rolls the case change back when the transition audit insert fails", async () => {
    const store = new FailingAuditStore([envelope(1)]);
    const service = new CDLCaseService(store);

    await expect(service.softDeleteCase(uuid(1), actorFor("admin"))).rejects.toThrow("synthetic audit insert failure");
    await expect(service.archiveCaseFromIPhone(uuid(1), 1, actorFor("admin"), "iphone-test")).rejects.toThrow(
      "synthetic audit insert failure"
    );
    expect((await store.getCase(uuid(1)))!.sync).toMatchObject({ syncVersion: 1, deletedAt: null });
    expect(await store.listAuditEvents()).toEqual([]);
    const page = await store.readCaseSyncPage({ limit: 10 });
    expect(page.rows.map((row) => row.position.xid)).toEqual(["1"]);

    store.failAudit = false;
    const archived = await service.softDeleteCase(uuid(1), actorFor("admin"));
    store.failAudit = true;
    await expect(service.unarchiveCase(uuid(1), archived.sync.syncVersion, actorFor("admin"))).rejects.toThrow(
      "synthetic audit insert failure"
    );
    expect((await store.getCase(uuid(1)))!.sync).toMatchObject({ syncVersion: 2, deletedAt: archived.sync.deletedAt });
    expect((await store.listAuditEvents(uuid(1))).map((event) => event.action)).toEqual(["soft_delete"]);
  });

  it("refuses a transition whose audit row describes a different case or time", async () => {
    const store = new MemoryCaseStore([envelope(1)]);
    const audit: AuditEvent = {
      id: "00000000-0000-4000-8000-0000000000a1",
      actorId: "synthetic-admin",
      role: "admin",
      action: "soft_delete",
      recordId: uuid(2),
      sourceClient: "web",
      timestamp: "2026-05-29T13:00:00.000Z",
      changedFields: ["deletedAt"]
    };
    const transition = {
      kind: "archive" as const,
      stableId: uuid(1),
      expectedSyncVersion: 1,
      timestamp: "2026-05-29T13:00:00.000Z",
      updateSource: "web" as const,
      sourceDeviceId: null,
      audit
    };

    await expect(store.applyCaseArchiveTransition(transition)).rejects.toThrow(/transitioned case/u);
    await expect(
      store.applyCaseArchiveTransition({
        ...transition,
        audit: { ...audit, recordId: uuid(1), timestamp: "2026-05-29T13:00:01.000Z" }
      })
    ).rejects.toThrow(/transition timestamp/u);
    expect((await store.getCase(uuid(1)))!.sync.deletedAt).toBeNull();
    expect(await store.listAuditEvents()).toEqual([]);
  });
});

describe("CDLCaseService generic writes carry archive state forward", () => {
  const submittedDeletedAt = "2026-05-29T13:00:00.000Z";
  const operator = actorFor("operator");

  type GenericWrite = (service: CDLCaseService, item: CDLCaseSyncEnvelope) => Promise<unknown>;
  const activeWritePaths: [string, GenericWrite, "update" | "batch_update"][] = [
    ["web PUT (updateCase)", (service, item) => service.updateCase(item.sync.stableId, item, operator), "update"],
    ["POST for an existing ID (createCase)", (service, item) => service.createCase(item, operator), "update"],
    ["legacy batch (batchSync)", (service, item) => service.batchSync([item], operator), "batch_update"]
  ];

  for (const [label, write, action] of activeWritePaths) {
    it(`${label} cannot archive an active case by supplying deletedAt`, async () => {
      const store = new MemoryCaseStore([envelope(1)]);
      const service = new CDLCaseService(store);

      await write(service, envelope(1, { sync: { baseSyncVersion: 1, deletedAt: submittedDeletedAt }, record: { caseType: "bridge" } }));

      const saved = await store.getCase(uuid(1));
      expect(saved!.sync).toMatchObject({ syncVersion: 2, deletedAt: null });
      expect(saved!.record.caseType).toBe("bridge");
      expect(await service.getCase(uuid(1))).toEqual(saved);
      const events = await store.listAuditEvents(uuid(1));
      expect(events.map((event) => event.action)).toEqual([action]);
      expect(events[0].changedFields).toEqual(["caseType"]);
      expect(events[0].changedFields).not.toContain("deletedAt");
    });
  }

  const admin = actorFor("admin");
  const archivedWritePaths: typeof activeWritePaths = [
    ["admin POST for an existing ID", (service, item) => service.createCase(item, admin), "update"],
    ["admin legacy batch", (service, item) => service.batchSync([item], admin), "batch_update"]
  ];
  for (const [label, write, action] of archivedWritePaths) {
    it(`${label} cannot unarchive an archived case by supplying a null deletedAt`, async () => {
      const { store, service, archived } = await archivedStore();

      await write(service, envelope(1, { sync: { baseSyncVersion: archived.sync.syncVersion, deletedAt: null }, record: { caseType: "bridge" } }));

      const saved = await store.getCase(uuid(1));
      expect(saved!.sync).toMatchObject({ syncVersion: 3, deletedAt: archived.sync.deletedAt });
      expect((await store.listAuditEvents(uuid(1))).map((event) => event.action).sort()).toEqual([action, "soft_delete"].sort());
    });
  }

  it("web PUT still treats an archived case as not found", async () => {
    const { store, service, archived } = await archivedStore();

    await expect(
      service.updateCase(uuid(1), envelope(1, { sync: { baseSyncVersion: archived.sync.syncVersion, deletedAt: null } }), operator)
    ).rejects.toBeInstanceOf(NotFoundError);
    expect((await store.getCase(uuid(1)))!.sync).toMatchObject({ syncVersion: 2, deletedAt: archived.sync.deletedAt });
  });

  it("creates a new case active even when the payload carries deletedAt", async () => {
    const store = new MemoryCaseStore();
    const service = new CDLCaseService(store);

    const created = await service.createCase(envelope(5, { sync: { deletedAt: submittedDeletedAt } }), operator);

    expect(created.sync.deletedAt).toBeNull();
    expect((await store.listAuditEvents(uuid(5))).map((event) => event.action)).toEqual(["create"]);
  });
});
