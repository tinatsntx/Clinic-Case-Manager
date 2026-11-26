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
 * key or audit_events_action_check violation) rolls the case update back.
 */
import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { runMigrations } from "../src/db/migrate";
import { PostgresCaseStore } from "../src/db/postgres";
import { syntheticSeedCases } from "../src/db/seedData";
import type { CaseArchiveTransition } from "../src/db/types";
import type { AuditEvent, CDLCaseSyncEnvelope } from "../src/types";

const databaseUrl = process.env.CASE_ARCHIVE_TEST_DATABASE_URL;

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
});
