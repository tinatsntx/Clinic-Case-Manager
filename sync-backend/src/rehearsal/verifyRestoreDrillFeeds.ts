import { runRebaselineSyncFeedAfterRestore } from "../admin/rebaselineSyncFeedAfterRestore";
import { buildApp } from "../app";
import { testConfig } from "../config";
import { createPostgresPool } from "../db/pool";
import { PostgresCaseStore } from "../db/postgres";
import { SYNC_FEED_COUNT_LIMIT, type SyncFeedStatus } from "../db/types";
import type { IPhoneSyncPullResponse } from "../services/cdlCaseSyncService";

const casePath = "/v1/sync/cdl-cases";
const contactPath = "/v1/doctor-contacts";
const clientId = "synthetic-restore-drill";
const headers = { "x-dev-role": "admin", "x-dev-user": clientId };
const rejectionCounter = "cdl_sync_epochless_push_rejections_total";

type App = ReturnType<typeof buildApp>;
type Identities = Map<string, boolean>;

async function withDrillApp<T>(
  databaseUrl: string,
  writesPaused: boolean,
  run: (app: App, pool: ReturnType<typeof createPostgresPool>) => Promise<T>
): Promise<T> {
  const pool = createPostgresPool({
    connectionString: databaseUrl,
    max: 2,
    connectionTimeoutMillis: 5_000,
    statement_timeout: 15_000,
    query_timeout: 20_000
  });
  const store = new PostgresCaseStore(databaseUrl, pool);
  let app: App | undefined;
  try {
    app = buildApp({
      config: testConfig({ iphoneBidirectionalSyncEnabled: true, doctorContactSyncEnabled: true, writesPaused }),
      store
    });
    // Inject the real routes without opening a listening socket.
    return await run(app, pool);
  } finally {
    if (app) await app.close();
    else await store.close();
  }
}

export class RestoreDrillCheckError extends Error {}

function requireCheck(condition: unknown, label: string): asserts condition {
  if (!condition) throw new RestoreDrillCheckError(label);
}

async function feedStatus(app: App) {
  const response = await app.inject({ method: "GET", url: casePath + "/feed-status", headers });
  requireCheck(response.statusCode === 200, "feed_status_unavailable");
  return response.json<Pick<SyncFeedStatus, "feedEpoch" | "generation" | "counts" | "hasFutureRows">>();
}

function pullCases(app: App, sinceCursor: string | null) {
  return app.inject({
    method: "POST", url: casePath + "/pull", headers, payload: { clientId, sinceCursor, limit: 1 }
  });
}

function pullContacts(app: App, query?: Record<string, string>) {
  return app.inject({ method: "GET", url: contactPath, query, headers });
}

function recordIdentities(
  expected: Identities, seen: Set<string>, active: string[], archived: string[], label: string
) {
  for (const [ids, isArchived] of [[active, false], [archived, true]] as const) {
    for (const id of ids) {
      requireCheck(expected.get(id) === isArchived && !seen.has(id), label);
      seen.add(id);
    }
  }
}

async function scanCases(app: App, expected: Identities, epoch: string) {
  const seen = new Set<string>();
  let cursor: string | null = null;
  let activeRows = 0;
  let tombstoneRows = 0;
  while (true) {
    const response = await pullCases(app, cursor);
    requireCheck(response.statusCode === 200, "case_pull_failed");
    const page = response.json<IPhoneSyncPullResponse>();
    requireCheck(page.feedEpoch === epoch, "case_pull_epoch_mismatch");
    const active = page.cases.map(({ sync }) => sync.stableId);
    const archived = page.tombstones.map(({ stableId }) => stableId);
    recordIdentities(expected, seen, active, archived, "case_pull_identity_mismatch");
    activeRows += active.length;
    tombstoneRows += archived.length;
    if (!page.hasMore) {
      requireCheck(seen.size === expected.size && page.nextCursor, "case_pull_incomplete");
      return { cursor: page.nextCursor, activeRows, tombstoneRows };
    }
    requireCheck(active.length + archived.length > 0 && page.nextCursor && page.nextCursor !== cursor,
      "case_pull_pagination_stalled");
    cursor = page.nextCursor;
  }
}

interface ContactPage {
  doctorContacts: { id: string }[];
  tombstones: { stableId: string }[];
  hasMore: boolean;
  nextCursor: string;
}

async function scanContacts(app: App, expected: Identities) {
  const seen = new Set<string>();
  let cursor: string | undefined;
  while (true) {
    // The default snapshot omits deleted contacts. Since zero includes the full feed.
    const response = await pullContacts(app, cursor ? { cursor } : { since: "0" });
    requireCheck(response.statusCode === 200, "contact_snapshot_failed");
    const page = response.json<ContactPage>();
    const active = page.doctorContacts.map(({ id }) => id);
    const archived = page.tombstones.map(({ stableId }) => stableId);
    recordIdentities(expected, seen, active, archived, "contact_snapshot_identity_mismatch");
    requireCheck(page.nextCursor && page.nextCursor !== cursor, "contact_snapshot_pagination_stalled");
    if (!page.hasMore) {
      requireCheck(seen.size === expected.size, "contact_snapshot_incomplete");
      return { checkpoint: page.nextCursor, contactRows: seen.size };
    }
    requireCheck(active.length + archived.length > 0, "contact_snapshot_pagination_stalled");
    cursor = page.nextCursor;
  }
}

export async function readDrillSource(databaseUrl: string) {
  return withDrillApp(databaseUrl, true, async (app, pool) => {
    const status = await feedStatus(app);
    const identities = async (table: "cdl_cases" | "doctor_contacts"): Promise<Identities> => {
      const { rows } = await pool.query<{ stable_id: string; archived: boolean }>(
        `SELECT stable_id, deleted_at IS NOT NULL AS archived FROM public.${table}`
      );
      return new Map(rows.map(({ stable_id, archived }) => [stable_id, archived]));
    };
    const cases = await identities("cdl_cases");
    const contacts = await identities("doctor_contacts");
    const feed = await scanCases(app, cases, status.feedEpoch);
    const contact = await scanContacts(app, contacts);
    requireCheck(feed.activeRows > 0 && feed.tombstoneRows > 0 && contact.contactRows > 0,
      "required_synthetic_fixtures_missing");
    return { status, cases, contacts, cursor: feed.cursor, checkpoint: contact.checkpoint };
  });
}

type Source = Awaited<ReturnType<typeof readDrillSource>>;

export async function rebaselineDrillTarget(databaseUrl: string, source: Source, args: string[]) {
  const before = await withDrillApp(databaseUrl, true, (app) => feedStatus(app));
  requireCheck(before.feedEpoch === source.status.feedEpoch && before.generation === source.status.generation,
    "restored_baseline_epoch_mismatch");
  let receipt = "";
  const exit = await runRebaselineSyncFeedAfterRestore(args, { DATABASE_URL: databaseUrl }, {
    stdout: { write: (value) => { receipt += String(value); return true; } },
    stderr: { write: () => true }
  });
  requireCheck(exit === 0, "restore_rebaseline_failed");
  return receipt.trim();
}

export async function verifyDrillTarget(databaseUrl: string, source: Source) {
  const evidence = await withDrillApp(databaseUrl, true, async (app) => {
    const status = await feedStatus(app);
    requireCheck(status.feedEpoch && status.feedEpoch !== source.status.feedEpoch &&
      BigInt(status.generation) === BigInt(source.status.generation) + 1n, "feed_epoch_not_rebaselined");
    const { activeRows, tombstoneRows } = await scanCases(app, source.cases, status.feedEpoch);
    requireCheck(status.hasFutureRows === false && status.counts.futureRows === 0 &&
      status.counts.activeRows === Math.min(activeRows, SYNC_FEED_COUNT_LIMIT) &&
      status.counts.tombstoneRows === Math.min(tombstoneRows, SYNC_FEED_COUNT_LIMIT), "feed_status_count_mismatch");
    const oldCase = await pullCases(app, source.cursor);
    requireCheck(oldCase.statusCode === 410 && oldCase.json().error === "cursor_reset" &&
      oldCase.json().feedEpoch === status.feedEpoch, "pre_backup_case_cursor_not_reset");
    const { contactRows } = await scanContacts(app, source.contacts);
    const oldContact = await pullContacts(app, { since: source.checkpoint });
    requireCheck(oldContact.statusCode === 410 && oldContact.json().error === "cursor_reset",
      "pre_backup_contact_checkpoint_not_reset");
    return { activeRows, tombstoneRows, contactRows, epoch: status.feedEpoch };
  });
  const epochlessPushRejections = await withDrillApp(databaseUrl, false, async (app) => {
    const metrics = async () => {
      const response = await app.inject({ method: "GET", url: casePath + "/metrics", headers });
      requireCheck(response.statusCode === 200, "sync_metrics_unavailable");
      return response.json<Record<typeof rejectionCounter, number>>()[rejectionCounter];
    };
    const before = await metrics();
    const response = await app.inject({
      method: "POST", url: casePath + "/push", headers,
      payload: { clientId, baseCursor: source.cursor, changes: [] }
    });
    const delta = await metrics() - before;
    requireCheck(response.statusCode === 410 && response.json().error === "cursor_reset" &&
      response.json().feedEpoch === evidence.epoch && delta === 1, "epochless_push_rejection_mismatch");
    return delta;
  });
  const { activeRows, tombstoneRows, contactRows } = evidence;
  return { activeRows, tombstoneRows, contactRows, epochlessPushRejections };
}
