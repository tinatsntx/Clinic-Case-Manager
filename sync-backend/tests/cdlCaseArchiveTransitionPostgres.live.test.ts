/**
 * Live PostgreSQL proof for PostgresCaseStore.applyCaseArchiveTransition (migration 043).
 *
 * Skipped unless CASE_ARCHIVE_TEST_DATABASE_URL is set. Point it only at a disposable database
 * that holds synthetic data: the test runs every migration, inserts synthetic CDL cases with
 * random UUIDs, and deletes those cases and their audit rows again in afterAll.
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
 * that the retry decision reads the case's latest audit row (not its sync fields), so a batch edit
 * after the archive, or a legacy archive row without client and version details, is a conflict.
 */
import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { runMigrations } from "../src/db/migrate";
import { PostgresCaseStore } from "../src/db/postgres";
import { CDLCaseService, SyncConflictError } from "../src/services/cdlCaseService";
import { CDLCaseSyncService } from "../src/services/cdlCaseSyncService";
import { syntheticSeedCases } from "../src/db/seedData";
import type { CaseArchiveTransition } from "../src/db/types";
import type { AuditEvent, CDLCaseSyncEnvelope } from "../src/types";

const databaseUrl = process.env.CASE_ARCHIVE_TEST_DATABASE_URL;
const syncMetadataRecordId = "00000000-0000-0000-0000-000000000000";
const liveOperatorId = "synthetic-live-operator";
const aboveIntegerRange = 2_147_483_648;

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

describe.skipIf(!databaseUrl)("PostgresCaseStore archive transitions against live PostgreSQL (synthetic data)", () => {
  let pool: Pool;
  let store: PostgresCaseStore;
  const createdIds: string[] = [];

  beforeAll(async () => {
    await runMigrations(databaseUrl!);
    pool = new Pool({ connectionString: databaseUrl, max: 2 });
    store = new PostgresCaseStore(databaseUrl!, pool);
  });

  afterAll(async () => {
    if (!pool) return;
    if (createdIds.length > 0) {
      await pool.query("DELETE FROM audit_events WHERE record_id = ANY($1::uuid[])", [createdIds]);
      await pool.query("DELETE FROM cdl_cases WHERE stable_id = ANY($1::uuid[])", [createdIds]);
    }
    await pool.query("DELETE FROM audit_events WHERE record_id = $1::uuid AND actor_id = $2", [
      syncMetadataRecordId,
      liveOperatorId
    ]);
    await pool.end();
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
    const feed = await store.readCaseSyncPage({ stableIds: [current.sync.stableId], limit: 5 });
    expect(feed.rows.map((row) => row.envelope.sync)).toEqual([expect.objectContaining({ syncVersion: 3, deletedAt: null })]);
  });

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
    const operator = { id: liveOperatorId, role: "operator" as const, authMode: "dev" as const };
    expect(await service.archiveCaseFromIPhone(active.sync.stableId, aboveIntegerRange, operator, "iphone-live-test")).toBeNull();
    const sync = new CDLCaseSyncService(store, 100, 1_048_576);
    const pushed = await sync.push(
      {
        clientId: "iphone-live-test",
        changes: [{ stableId: active.sync.stableId, baseSyncVersion: aboveIntegerRange, clientUpdatedAt: new Date().toISOString(), operation: "archive" }]
      },
      operator
    );
    expect(pushed.accepted).toEqual([]);
    expect(pushed.conflicts[0]).toMatchObject({ stableId: active.sync.stableId, operation: "archive", clientBaseSyncVersion: aboveIntegerRange });

    expect((await store.listAuditEvents(current.sync.stableId)).map((event) => event.action)).toEqual(["soft_delete"]);
    expect((await store.getCase(current.sync.stableId))!.sync).toMatchObject({ syncVersion: 2, deletedAt: archived!.sync.deletedAt });
    expect((await store.getCase(active.sync.stableId))!.sync).toMatchObject({ syncVersion: 1, deletedAt: null });
  });

  it("reports overlapping identical iPhone archives as one archived and one unchanged, with no conflict", async () => {
    const overlapping = new OverlappingReadPostgresStore(databaseUrl!, pool);
    const current = await syntheticCase();
    overlapping.gatedId = current.sync.stableId;
    const sync = new CDLCaseSyncService(overlapping, 100, 1_048_576);
    const operator = { id: liveOperatorId, role: "operator" as const, authMode: "dev" as const };
    const body = {
      clientId: "iphone-live-test",
      changes: [{ stableId: current.sync.stableId, baseSyncVersion: 1, clientUpdatedAt: new Date().toISOString(), operation: "archive" }]
    };

    const results = await Promise.all([sync.push(body, operator), sync.push(body, operator)]);

    expect(results.flatMap((result) => result.conflicts)).toEqual([]);
    expect(results.flatMap((result) => result.accepted.map((change) => change.status)).sort()).toEqual(["archived", "unchanged"]);
    expect((await store.getCase(current.sync.stableId))!.sync).toMatchObject({ syncVersion: 2, baseSyncVersion: 1 });
    expect((await store.listAuditEvents(current.sync.stableId)).map((event) => event.action)).toEqual(["iphone_sync_archive"]);
  });

  it("reports a conflict, not unchanged, when a web admin archive commits between the phone's read and its write", async () => {
    const racing = new WebAdminArchiveBeforePhonePostgresStore(databaseUrl!, pool);
    racing.webStore = store;
    const current = await syntheticCase();
    const sync = new CDLCaseSyncService(racing, 100, 1_048_576);
    const operator = { id: liveOperatorId, role: "operator" as const, authMode: "dev" as const };

    const pushed = await sync.push(
      {
        clientId: "iphone-live-test",
        changes: [{ stableId: current.sync.stableId, baseSyncVersion: 1, clientUpdatedAt: new Date().toISOString(), operation: "archive" }]
      },
      operator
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
    const overlapping = new OverlappingReadPostgresStore(databaseUrl!, pool);
    const current = await syntheticCase();
    overlapping.gatedId = current.sync.stableId;
    const sync = new CDLCaseSyncService(overlapping, 100, 1_048_576);
    const operator = { id: liveOperatorId, role: "operator" as const, authMode: "dev" as const };
    const body = (clientId: string) => ({
      clientId,
      changes: [{ stableId: current.sync.stableId, baseSyncVersion: 1, clientUpdatedAt: new Date().toISOString(), operation: "archive" }]
    });

    const results = await Promise.all([sync.push(body("iphone-live-test"), operator), sync.push(body("iphone-live-other"), operator)]);

    expect(results.flatMap((result) => result.accepted.map((change) => change.status))).toEqual(["archived"]);
    expect(results.flatMap((result) => result.conflicts)).toEqual([
      expect.objectContaining({ stableId: current.sync.stableId, operation: "archive", reason: "backend_deleted" })
    ]);
    expect((await store.listAuditEvents(current.sync.stableId)).map((event) => event.action).sort()).toEqual([
      "iphone_sync_archive",
      "iphone_sync_conflict"
    ]);
  });

  it("records the push client and versions on the iPhone archive row and reads the latest case audit event deterministically", async () => {
    const current = await syntheticCase();
    const sync = new CDLCaseSyncService(store, 100, 1_048_576);
    const operator = { id: liveOperatorId, role: "operator" as const, authMode: "dev" as const };

    const pushed = await sync.push(
      {
        clientId: "iphone-live-test",
        changes: [{ stableId: current.sync.stableId, baseSyncVersion: 1, clientUpdatedAt: new Date().toISOString(), operation: "archive" }]
      },
      operator
    );

    expect(pushed.accepted).toEqual([expect.objectContaining({ status: "archived", syncVersion: 2 })]);
    const archiveRow = await store.latestAuditEventForCase(current.sync.stableId);
    expect(archiveRow).toMatchObject({
      action: "iphone_sync_archive",
      actorId: liveOperatorId,
      sourceClient: "iphone-sync",
      changedFields: ["deletedAt", "baseSyncVersion:1", "syncVersion:2", "clientId:iphone-live-test"]
    });

    // Same server timestamp: id DESC breaks the tie; excluded actions are skipped.
    const tieTimestamp = new Date(Date.parse(archiveRow!.timestamp) + 1000).toISOString();
    const row = (id: string, action: AuditEvent["action"]): AuditEvent => ({
      id,
      actorId: liveOperatorId,
      role: "operator",
      action,
      recordId: current.sync.stableId,
      sourceClient: "iphone-sync",
      timestamp: tieTimestamp,
      changedFields: []
    });
    await store.addAuditEvent(row("00000000-0000-4000-8000-00000000d002", "batch_update"));
    await store.addAuditEvent(row("00000000-0000-4000-8000-00000000d001", "update"));
    expect((await store.latestAuditEventForCase(current.sync.stableId))!.id).toBe("00000000-0000-4000-8000-00000000d002");
    expect((await store.latestAuditEventForCase(current.sync.stableId, ["batch_update"]))!.id).toBe("00000000-0000-4000-8000-00000000d001");
    expect((await store.latestAuditEventForCase(current.sync.stableId, ["batch_update", "update"]))!.id).toBe(archiveRow!.id);
    expect(await store.latestAuditEventForCase(randomUUID())).toBeNull();
  });

  it("reports a conflict, not unchanged, when a legacy batch edit of the archived case lands before the phone archives that version", async () => {
    const current = await syntheticCase();
    const sync = new CDLCaseSyncService(store, 100, 1_048_576);
    const operator = { id: liveOperatorId, role: "operator" as const, authMode: "dev" as const };
    const archive = (baseSyncVersion: number) =>
      sync.push(
        {
          clientId: "iphone-live-test",
          changes: [{ stableId: current.sync.stableId, baseSyncVersion, clientUpdatedAt: new Date().toISOString(), operation: "archive" }]
        },
        operator
      );

    expect((await archive(1)).accepted).toEqual([expect.objectContaining({ status: "archived", syncVersion: 2 })]);
    const tombstoneCase = (await store.getCase(current.sync.stableId))!;
    const batch = await new CDLCaseService(store).batchSync(
      [{ ...tombstoneCase, record: { ...tombstoneCase.record, priority: "urgent" }, sync: { ...tombstoneCase.sync, baseSyncVersion: 2 } }],
      operator
    );
    expect(batch.accepted).toHaveLength(1);
    expect((await store.getCase(current.sync.stableId))!.sync).toMatchObject({
      syncVersion: 3,
      deletedAt: tombstoneCase.sync.deletedAt,
      updatedAt: tombstoneCase.sync.updatedAt,
      updateSource: "iphone",
      sourceDeviceId: "iphone-live-test",
      updatedByUserId: liveOperatorId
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
    const operator = { id: liveOperatorId, role: "operator" as const, authMode: "dev" as const };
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
          updatedByUserId: liveOperatorId
        }
      });
      expect(legacy!.sync.deletedAt).toBe(archivedAt);
      await store.addAuditEvent({
        id: randomUUID(),
        actorId: liveOperatorId,
        role: "operator",
        action: "iphone_sync_archive",
        recordId: stableId,
        sourceClient: "iphone-sync",
        timestamp: archivedAt,
        changedFields
      });

      const pushed = await sync.push(
        { clientId: "iphone-live-test", changes: [{ stableId, baseSyncVersion: 1, clientUpdatedAt: new Date().toISOString(), operation: "archive" }] },
        operator
      );

      expect(pushed.accepted).toEqual([]);
      expect(pushed.conflicts).toEqual([expect.objectContaining({ stableId, operation: "archive", reason: "backend_deleted" })]);
      expect((await store.listAuditEvents(stableId)).map((event) => event.action).sort()).toEqual(["iphone_sync_archive", "iphone_sync_conflict"]);
    }
  });
});
