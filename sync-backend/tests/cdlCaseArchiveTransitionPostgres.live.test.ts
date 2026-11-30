/**
 * Live PostgreSQL proof for PostgresCaseStore.applyCaseArchiveTransition (migration 043).
 *
 * CLINIC_POSTGRES_TEST_DATABASE_URL or CASE_ARCHIVE_TEST_DATABASE_URL must point to a loopback
 * CCM test database. Its role creates and drops a separate database for this suite.
 *
 *   CASE_ARCHIVE_TEST_DATABASE_URL=<disposable synthetic database URL> \
 *     npx vitest run tests/cdlCaseArchiveTransitionPostgres.live.test.ts
 *
 * Proves against a real server that the archive/unarchive update and its audit row commit
 * together: a failed version check inserts zero audit rows, and a failed audit insert (duplicate
 * key or audit_events_action_check violation) rolls the case update back. Also proves that a
 * stale version above the integer range is a clean version miss (no 22003 binding error), and that
 * overlapping identical iPhone archives report one archived and one unchanged with no conflict,
 * while a web admin archive or another phone client's archive racing the phone is a conflict, and
 * that the retry decision reads the case's exact iphone_sync_archive audit row (not its sync fields
 * and not audit timestamp order), so a batch edit after the archive, or a legacy archive row without
 * client and version details, is a conflict, while an earlier write whose audit row ties the
 * archive's timestamp and sorts after it still lets the identical retry report unchanged.
 */
import { randomUUID } from "node:crypto";
import type { Pool } from "pg";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { runMigrations } from "../src/db/migrate";
import { PostgresCaseStore } from "../src/db/postgres";
import { MemoryCaseStore } from "../src/db/memoryStore";
import { CDLCaseService, SyncConflictError } from "../src/services/cdlCaseService";
import { CDLCaseSyncService } from "../src/services/cdlCaseSyncService";
import { seedSyntheticCases } from "../src/db/seed";
import { syntheticSeedCases } from "../src/db/seedData";
import type { CaseArchiveTransition } from "../src/db/types";
import type { AuditEvent, CDLCaseSyncEnvelope, StoredIPhoneDashboardSnapshot } from "../src/types";
import { registerArchivedCaseAccessTests } from "./helpers/archivedCaseAccess";
import { clinicTestPool, createClinicTestDatabase } from "./helpers/clinicPostgresTestUrl";

const bootstrapUrl = process.env.CLINIC_POSTGRES_TEST_DATABASE_URL ?? process.env.CASE_ARCHIVE_TEST_DATABASE_URL;
const liveAdminId = "synthetic-live-phone-admin";
const aboveIntegerRange = 2_147_483_648;

// Dashboard snapshots use a singleton table. Keep the fixture's snapshot isolated while exercising
// the real PostgreSQL visibility query for the cases it references.
class ArchiveAccessPostgresStore extends PostgresCaseStore {
  private readonly snapshots = new MemoryCaseStore();

  override getIPhoneDashboardSnapshot() {
    return this.snapshots.getIPhoneDashboardSnapshot();
  }

  override saveIPhoneDashboardSnapshot(snapshot: StoredIPhoneDashboardSnapshot) {
    return this.snapshots.saveIPhoneDashboardSnapshot(snapshot);
  }
}

/** The first two getCase reads of the gated case wait for each other, so both pushes see it active. */
class OverlappingReadPostgresStore extends PostgresCaseStore {
  private waiting: Array<() => void> = [];
  private remaining = 2;
  gatedId = "";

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

/**
 * Every audit row gets one server timestamp and each later row a lower id (same random prefix), so
 * an earlier write's row wins a timestamp-then-id ordering over the archive that followed it.
 */
class TiedAuditClockPostgresStore extends PostgresCaseStore {
  readonly tiedAt = new Date().toISOString();
  private readonly prefix = randomUUID().slice(0, 8);
  private nextId = 0xfff;

  private tiedId(): string {
    return `${this.prefix}-0000-4000-8000-${(this.nextId--).toString(16).padStart(12, "0")}`;
  }

  override async addAuditEvent(event: AuditEvent): Promise<void> {
    return super.addAuditEvent({ ...event, id: this.tiedId(), timestamp: this.tiedAt });
  }

  override async applyCaseArchiveTransition(transition: CaseArchiveTransition): Promise<CDLCaseSyncEnvelope | null> {
    return super.applyCaseArchiveTransition({
      ...transition,
      timestamp: this.tiedAt,
      audit: { ...transition.audit, id: this.tiedId(), timestamp: this.tiedAt }
    });
  }
}

/**
 * A real web admin archive (CDLCaseService.softDeleteCase on a plain store) of the same version
 * commits after the phone read the case and before the phone's version-checked archive.
 */
class WebAdminArchiveBeforePhonePostgresStore extends PostgresCaseStore {
  private interleaved = false;
  webStore: PostgresCaseStore | null = null;

  override async applyCaseArchiveTransition(transition: CaseArchiveTransition): Promise<CDLCaseSyncEnvelope | null> {
    if (!this.interleaved && transition.audit.action === "iphone_sync_archive") {
      this.interleaved = true;
      await new CDLCaseService(this.webStore!).softDeleteCase(transition.stableId, {
        id: "synthetic-live-admin",
        role: "admin",
        authMode: "dev"
      });
    }
    return super.applyCaseArchiveTransition(transition);
  }
}

it("rejects remote and non-test archive rehearsal targets before opening a connection", async () => {
  for (const invalid of ["postgresql://db.invalid/ccm_archive_test", "postgres://localhost/clinic"]) {
    await expect(createClinicTestDatabase(invalid)).rejects.toThrow("loopback CCM test database");
  }
});

describe.skipIf(!bootstrapUrl)("PostgresCaseStore archive transitions against live PostgreSQL (synthetic data)", () => {
  let scenario: Awaited<ReturnType<typeof createClinicTestDatabase>>;
  let databaseUrl: string;
  let pool: Pool;
  let store: PostgresCaseStore;
  const createdIds: string[] = [];

  registerArchivedCaseAccessTests((caseIds) => {
    createdIds.push(...caseIds);
    return new ArchiveAccessPostgresStore(databaseUrl, clinicTestPool(databaseUrl));
  });

  beforeAll(async () => {
    scenario = await createClinicTestDatabase(bootstrapUrl!);
    databaseUrl = scenario.url;
    await runMigrations(databaseUrl, { createPool: clinicTestPool });
    pool = clinicTestPool(databaseUrl);
    store = new PostgresCaseStore(databaseUrl, pool);
  }, 60000);

  afterEach(async () => {
    if (!pool || !createdIds.length) return;
    await pool.query("DELETE FROM iphone_archive_admissions WHERE split_part(item, ':', 2) = ANY($1::text[])", [createdIds]);
    await pool.query("DELETE FROM audit_events WHERE record_id = ANY($1::uuid[])", [createdIds]);
    await pool.query("DELETE FROM cdl_cases WHERE stable_id = ANY($1::uuid[])", [createdIds]);
    createdIds.length = 0;
  });

  afterAll(async () => {
    try { await pool?.end(); }
    finally { await scenario?.drop(); }
  });

  async function syntheticCase(): Promise<CDLCaseSyncEnvelope> {
    const stableId = randomUUID();
    createdIds.push(stableId);
    const seed = syntheticSeedCases[0];
    const saved = await store.saveCase({
      ...seed,
      record: { ...seed.record, id: stableId, patientIdentifier: "SYNTHETIC, S9043" },
      sync: { ...seed.sync, stableId, syncVersion: 1, baseSyncVersion: 0, deletedAt: null }
    });
    expect(saved).not.toBeNull();
    return saved!;
  }

  function transition(
    current: CDLCaseSyncEnvelope,
    kind: CaseArchiveTransition["kind"],
    overrides: Partial<AuditEvent> = {}
  ): CaseArchiveTransition {
    const timestamp = new Date().toISOString();
    return {
      kind,
      stableId: current.sync.stableId,
      expectedSyncVersion: current.sync.syncVersion,
      timestamp,
      updateSource: "web",
      sourceDeviceId: null,
      audit: {
        id: randomUUID(),
        actorId: "synthetic-live-admin",
        role: "admin",
        action: kind === "archive" ? "soft_delete" : "soft_restore",
        recordId: current.sync.stableId,
        sourceClient: "web",
        timestamp,
        changedFields: ["deletedAt"],
        ...overrides
      }
    };
  }

  it("archives then unarchives, writing exactly one audit row per transition", async () => {
    const current = await syntheticCase();

    const archived = await store.applyCaseArchiveTransition(transition(current, "archive"));
    expect(archived!.sync).toMatchObject({ syncVersion: 2, baseSyncVersion: 1, updatedByUserId: "synthetic-live-admin" });
    expect(archived!.sync.deletedAt).toBe(archived!.sync.updatedAt);

    const restored = await store.applyCaseArchiveTransition(transition(archived!, "unarchive"));
    expect(restored!.sync).toMatchObject({ syncVersion: 3, baseSyncVersion: 2, deletedAt: null });

    const events = await store.listAuditEvents(current.sync.stableId);
    expect(events.map((event) => event.action).sort()).toEqual(["soft_delete", "soft_restore"]);
    expect(events.every((event) => event.changedFields.join() === "deletedAt")).toBe(true);
    // Another suite can hold the cluster-wide snapshot fence in its own database.
    await vi.waitFor(async () => {
      const feed = await store.readCaseSyncPage({ stableIds: [current.sync.stableId], limit: 5 });
      expect(feed.rows.map((row) => row.envelope.sync)).toEqual([expect.objectContaining({ syncVersion: 3, deletedAt: null })]);
    }, { timeout: 12000, interval: 50 });
  }, 15000);

  it("inserts zero audit rows when the version check or archive state does not match", async () => {
    const current = await syntheticCase();

    expect(await store.applyCaseArchiveTransition({ ...transition(current, "archive"), expectedSyncVersion: 7 })).toBeNull();
    expect(await store.applyCaseArchiveTransition(transition(current, "unarchive"))).toBeNull();

    expect(await store.listAuditEvents(current.sync.stableId)).toEqual([]);
    expect((await store.getCase(current.sync.stableId))!.sync).toMatchObject({ syncVersion: 1, deletedAt: null });
  });

  it("rolls the case update back when the audit insert fails", async () => {
    const current = await syntheticCase();
    const first = transition(current, "archive");
    const archived = await store.applyCaseArchiveTransition(first);

    // Duplicate audit id: the INSERT violates audit_events_pkey after the UPDATE matched.
    await expect(
      store.applyCaseArchiveTransition(transition(archived!, "unarchive", { id: first.audit.id }))
    ).rejects.toMatchObject({ code: "23505" });
    // Action outside audit_events_action_check.
    await expect(
      store.applyCaseArchiveTransition(
        transition(archived!, "unarchive", { action: "synthetic_not_allowed" as AuditEvent["action"] })
      )
    ).rejects.toMatchObject({ code: "23514" });

    const latest = await store.getCase(current.sync.stableId);
    expect(latest!.sync).toMatchObject({ syncVersion: 2, deletedAt: archived!.sync.deletedAt });
    expect((await store.listAuditEvents(current.sync.stableId)).map((event) => event.action)).toEqual(["soft_delete"]);
  });

  it("treats a stale version above the integer range as a clean version miss, not a binding error", async () => {
    const current = await syntheticCase();

    expect(await store.applyCaseArchiveTransition({ ...transition(current, "archive"), expectedSyncVersion: aboveIntegerRange })).toBeNull();
    const archived = await store.applyCaseArchiveTransition(transition(current, "archive"));
    expect(
      await store.applyCaseArchiveTransition({ ...transition(archived!, "unarchive"), expectedSyncVersion: aboveIntegerRange })
    ).toBeNull();

    const service = new CDLCaseService(store);
    const admin = { id: "synthetic-live-admin", role: "admin" as const, authMode: "dev" as const };
    const stale = await service.unarchiveCase(current.sync.stableId, aboveIntegerRange, admin).then(
      () => null,
      (error: unknown) => error
    );
    expect(stale).toBeInstanceOf(SyncConflictError);
    expect((stale as SyncConflictError).response).toMatchObject({
      serverSyncVersion: 2,
      clientBaseSyncVersion: aboveIntegerRange,
      conflictingFields: ["deletedAt"]
    });

    const active = await syntheticCase();
    const phoneAdmin = { id: liveAdminId, role: "admin" as const, authMode: "dev" as const };
    expect(await service.archiveCaseFromIPhone(active.sync.stableId, aboveIntegerRange, phoneAdmin, "iphone-live-test")).toBeNull();
    const sync = new CDLCaseSyncService(store, 100, 1_048_576);
    const pushed = await sync.push(
      {
        clientId: "iphone-live-test",
        changes: [{ stableId: active.sync.stableId, baseSyncVersion: aboveIntegerRange, clientUpdatedAt: new Date().toISOString(), operation: "archive" }]
      },
      phoneAdmin
    );
    expect(pushed.accepted).toEqual([]);
    expect(pushed.conflicts[0]).toMatchObject({ stableId: active.sync.stableId, operation: "archive", clientBaseSyncVersion: aboveIntegerRange });

    expect((await store.listAuditEvents(current.sync.stableId)).map((event) => event.action)).toEqual(["soft_delete"]);
    expect((await store.getCase(current.sync.stableId))!.sync).toMatchObject({ syncVersion: 2, deletedAt: archived!.sync.deletedAt });
    expect((await store.getCase(active.sync.stableId))!.sync).toMatchObject({ syncVersion: 1, deletedAt: null });
  });

  it("reports overlapping identical iPhone archives as one archived and one unchanged, with no conflict", async () => {
    const overlapping = new OverlappingReadPostgresStore(databaseUrl, pool);
    const current = await syntheticCase();
    overlapping.gatedId = current.sync.stableId;
    const sync = new CDLCaseSyncService(overlapping, 100, 1_048_576);
    const admin = { id: liveAdminId, role: "admin" as const, authMode: "dev" as const };
    const body = {
      clientId: "iphone-live-test",
      changes: [{ stableId: current.sync.stableId, baseSyncVersion: 1, clientUpdatedAt: new Date().toISOString(), operation: "archive" }]
    };

    const results = await Promise.all([sync.push(body, admin), sync.push(body, admin)]);

    expect(results.flatMap((result) => result.conflicts)).toEqual([]);
    expect(results.flatMap((result) => result.accepted.map((change) => change.status)).sort()).toEqual(["archived", "unchanged"]);
    expect((await store.getCase(current.sync.stableId))!.sync).toMatchObject({ syncVersion: 2, baseSyncVersion: 1 });
    expect((await store.listAuditEvents(current.sync.stableId)).map((event) => event.action)).toEqual(["iphone_sync_archive"]);
  });

  it("reports a conflict, not unchanged, when a web admin archive commits between the phone's read and its write", async () => {
    const racing = new WebAdminArchiveBeforePhonePostgresStore(databaseUrl, pool);
    racing.webStore = store;
    const current = await syntheticCase();
    const sync = new CDLCaseSyncService(racing, 100, 1_048_576);
    const admin = { id: liveAdminId, role: "admin" as const, authMode: "dev" as const };

    const pushed = await sync.push(
      {
        clientId: "iphone-live-test",
        changes: [{ stableId: current.sync.stableId, baseSyncVersion: 1, clientUpdatedAt: new Date().toISOString(), operation: "archive" }]
      },
      admin
    );

    expect(pushed.accepted).toEqual([]);
    expect(pushed.conflicts).toEqual([
      expect.objectContaining({ stableId: current.sync.stableId, operation: "archive", reason: "backend_deleted", clientBaseSyncVersion: 1 })
    ]);
    expect((await store.getCase(current.sync.stableId))!.sync).toMatchObject({
      syncVersion: 2,
      baseSyncVersion: 1,
      updateSource: "web",
      updatedByUserId: "synthetic-live-admin"
    });
    expect((await store.listAuditEvents(current.sync.stableId)).map((event) => event.action).sort()).toEqual([
      "iphone_sync_conflict",
      "soft_delete"
    ]);
  });

  it("reports a conflict for a second phone client whose overlapping archive of the same version lost", async () => {
    const overlapping = new OverlappingReadPostgresStore(databaseUrl, pool);
    const current = await syntheticCase();
    overlapping.gatedId = current.sync.stableId;
    const sync = new CDLCaseSyncService(overlapping, 100, 1_048_576);
    const admin = { id: liveAdminId, role: "admin" as const, authMode: "dev" as const };
    const body = (clientId: string) => ({
      clientId,
      changes: [{ stableId: current.sync.stableId, baseSyncVersion: 1, clientUpdatedAt: new Date().toISOString(), operation: "archive" }]
    });

    const results = await Promise.all([sync.push(body("iphone-live-test"), admin), sync.push(body("iphone-live-other"), admin)]);

    expect(results.flatMap((result) => result.accepted.map((change) => change.status))).toEqual(["archived"]);
    expect(results.flatMap((result) => result.conflicts)).toEqual([
      expect.objectContaining({ stableId: current.sync.stableId, operation: "archive", reason: "backend_deleted" })
    ]);
    expect((await store.listAuditEvents(current.sync.stableId)).map((event) => event.action).sort()).toEqual([
      "iphone_sync_archive",
      "iphone_sync_conflict"
    ]);
  });

  it("records the push client and versions on the iPhone archive row and finds it by exact match, not by order", async () => {
    const current = await syntheticCase();
    const sync = new CDLCaseSyncService(store, 100, 1_048_576);
    const admin = { id: liveAdminId, role: "admin" as const, authMode: "dev" as const };

    const pushed = await sync.push(
      {
        clientId: "iphone-live-test",
        changes: [{ stableId: current.sync.stableId, baseSyncVersion: 1, clientUpdatedAt: new Date().toISOString(), operation: "archive" }]
      },
      admin
    );

    expect(pushed.accepted).toEqual([expect.objectContaining({ status: "archived", syncVersion: 2 })]);
    const archiveRow = (await store.listAuditEvents(current.sync.stableId)).find((event) => event.action === "iphone_sync_archive");
    expect(archiveRow).toMatchObject({
      action: "iphone_sync_archive",
      actorId: liveAdminId,
      sourceClient: "iphone-sync",
      changedFields: ["deletedAt", "baseSyncVersion:1", "syncVersion:2", "clientId:iphone-live-test"]
    });

    const match = {
      action: "iphone_sync_archive" as const,
      actorId: liveAdminId,
      changedFields: ["baseSyncVersion:1", "syncVersion:2", "clientId:iphone-live-test"]
    };
    // Rows tied on the archive's timestamp with the highest possible id, or newer, do not change the match.
    const row = (id: string, action: AuditEvent["action"], timestamp: string): AuditEvent => ({
      id,
      actorId: liveAdminId,
      role: "admin",
      action,
      recordId: current.sync.stableId,
      sourceClient: "iphone-sync",
      timestamp,
      changedFields: ["priority"]
    });
    await store.addAuditEvent(row(`ffffffff-ffff-4fff-bfff-${randomUUID().slice(-12)}`, "update", archiveRow!.timestamp));
    await store.addAuditEvent(row(randomUUID(), "batch_update", new Date(Date.parse(archiveRow!.timestamp) + 1000).toISOString()));
    expect((await store.findCaseAuditEvent(current.sync.stableId, match))!.id).toBe(archiveRow!.id);
    expect(await store.findCaseAuditEvent(current.sync.stableId, { ...match, actorId: "synthetic-live-admin" })).toBeNull();
    expect(await store.findCaseAuditEvent(current.sync.stableId, { ...match, action: "soft_delete" })).toBeNull();
    expect(
      await store.findCaseAuditEvent(current.sync.stableId, { ...match, changedFields: ["baseSyncVersion:2", "syncVersion:3", "clientId:iphone-live-test"] })
    ).toBeNull();
    expect(await store.findCaseAuditEvent(current.sync.stableId, { ...match, changedFields: [...match.changedFields, "clientId:iphone-other"] })).toBeNull();
    expect(await store.findCaseAuditEvent(randomUUID(), match)).toBeNull();
  });

  it("keeps an identical archive retry unchanged when an earlier upsert's audit row ties the archive's timestamp and sorts after it", async () => {
    const current = await syntheticCase();
    const tiedStore = new TiedAuditClockPostgresStore(databaseUrl, pool);
    const sync = new CDLCaseSyncService(tiedStore, 100, 1_048_576);
    const admin = { id: liveAdminId, role: "admin" as const, authMode: "dev" as const };
    const edited = { ...current, record: { ...current.record, priority: "urgent" as const } };
    const archive = { stableId: current.sync.stableId, baseSyncVersion: 2, clientUpdatedAt: new Date().toISOString(), operation: "archive" as const };

    const first = await sync.push(
      {
        clientId: "iphone-live-test",
        changes: [
          { stableId: current.sync.stableId, baseSyncVersion: 1, clientUpdatedAt: new Date().toISOString(), operation: "upsert", case: edited },
          archive
        ]
      },
      admin
    );
    expect(first.accepted).toEqual([
      expect.objectContaining({ operation: "upsert", status: "updated", syncVersion: 2 }),
      expect.objectContaining({ operation: "archive", status: "archived", syncVersion: 3 })
    ]);
    const history = await store.listAuditEvents(current.sync.stableId);
    expect(history.map((event) => event.timestamp)).toEqual([tiedStore.tiedAt, tiedStore.tiedAt]);
    const updateRow = history.find((event) => event.action === "update")!;
    const archiveRow = history.find((event) => event.action === "iphone_sync_archive")!;
    // PostgreSQL puts the earlier update first on (timestamp DESC, id DESC).
    const ordered = await pool.query("SELECT id FROM audit_events WHERE record_id = $1 ORDER BY timestamp DESC, id DESC", [current.sync.stableId]);
    expect(ordered.rows.map((r: { id: string }) => r.id)).toEqual([updateRow.id, archiveRow.id]);

    const retry = await sync.push({ clientId: "iphone-live-test", changes: [archive] }, admin);

    expect(retry.conflicts).toEqual([]);
    expect(retry.accepted).toEqual([expect.objectContaining({ stableId: current.sync.stableId, status: "unchanged", syncVersion: 3 })]);
    expect((await store.listAuditEvents(current.sync.stableId)).map((event) => event.action).sort()).toEqual(["iphone_sync_archive", "update"]);
  });

  it("reports a conflict, not unchanged, when a legacy batch edit of the archived case lands before the phone archives that version", async () => {
    const current = await syntheticCase();
    const sync = new CDLCaseSyncService(store, 100, 1_048_576);
    const admin = { id: liveAdminId, role: "admin" as const, authMode: "dev" as const };
    const archive = (baseSyncVersion: number) =>
      sync.push(
        {
          clientId: "iphone-live-test",
          changes: [{ stableId: current.sync.stableId, baseSyncVersion, clientUpdatedAt: new Date().toISOString(), operation: "archive" }]
        },
        admin
      );

    expect((await archive(1)).accepted).toEqual([expect.objectContaining({ status: "archived", syncVersion: 2 })]);
    const tombstoneCase = (await store.getCase(current.sync.stableId))!;
    const batch = await new CDLCaseService(store).batchSync(
      [{ ...tombstoneCase, record: { ...tombstoneCase.record, priority: "urgent" }, sync: { ...tombstoneCase.sync, baseSyncVersion: 2 } }],
      admin
    );
    expect(batch.accepted).toHaveLength(1);
    expect((await store.getCase(current.sync.stableId))!.sync).toMatchObject({
      syncVersion: 3,
      deletedAt: tombstoneCase.sync.deletedAt,
      updatedAt: tombstoneCase.sync.updatedAt,
      updateSource: "iphone",
      sourceDeviceId: "iphone-live-test",
      updatedByUserId: liveAdminId
    });

    const pushed = await archive(2);

    expect(pushed.accepted).toEqual([]);
    expect(pushed.conflicts).toEqual([
      expect.objectContaining({ stableId: current.sync.stableId, operation: "archive", reason: "backend_deleted", serverSyncVersion: 3, clientBaseSyncVersion: 2 })
    ]);
    expect((await store.listAuditEvents(current.sync.stableId)).map((event) => event.action).sort()).toEqual([
      "batch_update",
      "iphone_sync_archive",
      "iphone_sync_conflict"
    ]);
  });

  it("treats a retry against a legacy iphone_sync_archive row without the client or version details as a conflict", async () => {
    const sync = new CDLCaseSyncService(store, 100, 1_048_576);
    const admin = { id: liveAdminId, role: "admin" as const, authMode: "dev" as const };
    const seed = syntheticSeedCases[0];

    for (const changedFields of [["deletedAt"], ["deletedAt", "clientId:iphone-live-test"]]) {
      const stableId = randomUUID();
      createdIds.push(stableId);
      const archivedAt = new Date().toISOString();
      // Case sync fields that look exactly like this phone's archive; only the history row is legacy.
      const legacy = await store.saveCase({
        ...seed,
        record: { ...seed.record, id: stableId, patientIdentifier: "SYNTHETIC, S9044" },
        sync: {
          ...seed.sync,
          stableId,
          syncVersion: 2,
          baseSyncVersion: 1,
          updatedAt: archivedAt,
          deletedAt: archivedAt,
          updateSource: "iphone",
          sourceDeviceId: "iphone-live-test",
          updatedByUserId: liveAdminId
        }
      });
      expect(legacy!.sync.deletedAt).toBe(archivedAt);
      await store.addAuditEvent({
        id: randomUUID(),
        actorId: liveAdminId,
        role: "admin",
        action: "iphone_sync_archive",
        recordId: stableId,
        sourceClient: "iphone-sync",
        timestamp: archivedAt,
        changedFields
      });

      const pushed = await sync.push(
        { clientId: "iphone-live-test", changes: [{ stableId, baseSyncVersion: 1, clientUpdatedAt: new Date().toISOString(), operation: "archive" }] },
        admin
      );

      expect(pushed.accepted).toEqual([]);
      expect(pushed.conflicts).toEqual([expect.objectContaining({ stableId, operation: "archive", reason: "backend_deleted" })]);
      expect((await store.listAuditEvents(stableId)).map((event) => event.action).sort()).toEqual(["iphone_sync_archive", "iphone_sync_conflict"]);
    }
  });

  it("re-running the synthetic seeder keeps an existing seed case's version and archive instead of overwriting it", async () => {
    const seedIds = syntheticSeedCases.map((seedCase) => seedCase.sync.stableId);
    // This test owns the fixed seed ids only on a database that has none of them yet; never touch
    // (or clean up) seed rows that existed before it ran.
    const existing = await pool.query("SELECT count(*)::int AS n FROM cdl_cases WHERE stable_id = ANY($1::uuid[])", [seedIds]);
    expect(existing.rows[0].n, "seed regression needs a database without the fixed seed cases").toBe(0);
    try {
      await seedSyntheticCases(databaseUrl);
      const seeded = await store.getCase(seedIds[0]);
      expect(seeded).not.toBeNull();
      const archived = await new CDLCaseService(store).softDeleteCase(seedIds[0], {
        id: "synthetic-live-admin",
        role: "admin",
        authMode: "dev"
      });
      expect(archived.sync.syncVersion).toBe(seeded!.sync.syncVersion + 1);

      await seedSyntheticCases(databaseUrl);

      const row = (await pool.query("SELECT sync_version, deleted_at FROM cdl_cases WHERE stable_id = $1", [seedIds[0]])).rows[0];
      expect(Number(row.sync_version)).toBe(archived.sync.syncVersion);
      expect(row.deleted_at).not.toBeNull();
    } finally {
      await pool.query("DELETE FROM audit_events WHERE record_id = ANY($1::uuid[])", [seedIds]);
      await pool.query("DELETE FROM cdl_cases WHERE stable_id = ANY($1::uuid[])", [seedIds]);
    }
  });
});
