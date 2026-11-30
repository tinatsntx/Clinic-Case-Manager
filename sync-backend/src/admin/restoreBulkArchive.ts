import { readFileSync } from "node:fs";
import { parseArgs } from "node:util";
import type { Pool } from "pg";
import { createPostgresPool } from "../db/pool";
import { PostgresCaseStore } from "../db/postgres";
import { CDLCaseService, NotFoundError, SyncConflictError } from "../services/cdlCaseService";
import type { Actor } from "../types";
import { offsetDatetimeStringSchema } from "../validation/offsetDatetime";

export interface RestoreOptions {
  from: string;
  to: string;
  actor?: string;
  device?: string;
  ids?: string[];
  apply: boolean;
}

function readIds(path: string): string[] {
  const ids = readFileSync(path, "utf8").replace(/^\uFEFF/u, "").trim().toLowerCase().split(/\r?\n/u);
  const uuid = /^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/u;
  if (!ids.every(id => uuid.test(id)) || new Set(ids).size !== ids.length) throw new Error("invalid_ids_file");
  return ids;
}

export function parseRestoreArgs(args: string[]): RestoreOptions {
  const { values, tokens } = parseArgs({ args, tokens: true, options: {
    from: { type: "string" }, to: { type: "string" }, actor: { type: "string" },
    device: { type: "string" }, "ids-file": { type: "string" }, apply: { type: "boolean" }
  } });
  const names = tokens.flatMap(token => token.kind === "option" ? [token.name] : []);
  const { from, to, actor, device } = values;
  if (new Set(names).size !== names.length || !from || !to ||
      ![from, to].every(t => offsetDatetimeStringSchema.safeParse(t).success && !/\.\d{4}/u.test(t)) ||
      !(Date.parse(from) < Date.parse(to)) || (!actor && !device) ||
      [actor, device].some(id => id !== undefined && (!id.trim() || id !== id.trim() || id.length > 160 || id.startsWith("--")))) {
    throw new Error("invalid_restore_options");
  }
  const ids = values["ids-file"] === undefined ? undefined : readIds(values["ids-file"]);
  return { from, to, actor, device, ids, apply: values.apply === true };
}

// Keep the LEFT JOIN: an operator must see tombstones even when the audit is
// missing or too late. Both discovery and the locked recheck use this statement.
const inspectTombstones = `
  SELECT c.stable_id, c.sync_version, c.deleted_at, a.id AS audit_id,
    CASE WHEN $4::text IS NULL THEN a.actor_id = $3
         ELSE ('clientId:' || $4) = ANY(a.changed_fields) END AS incident_identity,
    a.actor_id = c.updated_by_user_id
      AND ($3::text IS NULL OR a.actor_id = $3)
      AND ($4::text IS NULL OR ('clientId:' || $4) = ANY(a.changed_fields)) AS matches_identity,
    c.updated_at = c.deleted_at AND activity.total = activity.companions AND
      CASE WHEN a.changed_fields = ARRAY['deletedAt']::text[] THEN
        -- Legacy atomic archives have the same timestamp. The older batch format
        -- also wrote one soft_delete before the delayed phone audit.
        activity.companions <= 1 AND (a.timestamp = c.deleted_at OR activity.companions = 1)
      ELSE
        a.timestamp = c.deleted_at AND c.base_sync_version = c.sync_version::bigint - 1
        AND cardinality(a.changed_fields) = 4 AND EXISTS (
          SELECT 1 FROM unnest(a.changed_fields) field WHERE field LIKE 'clientId:_%'
        )
        AND a.changed_fields @> ARRAY['deletedAt', 'baseSyncVersion:' || c.base_sync_version,
                                      'syncVersion:' || c.sync_version]
      END AS untouched_archive
  FROM cdl_cases c
  LEFT JOIN audit_events a ON a.record_id = c.stable_id AND a.action = 'iphone_sync_archive'
    AND a.source_client = 'iphone-sync' AND a.timestamp >= c.deleted_at
    AND a.timestamp <= c.deleted_at + interval '3 minutes'
  LEFT JOIN LATERAL (
    SELECT count(*) AS total, count(*) FILTER (WHERE a.changed_fields = ARRAY['deletedAt']::text[]
      AND e.action = 'soft_delete' AND e.actor_id = a.actor_id AND e.timestamp <= a.timestamp
      AND e.changed_fields = ARRAY['deletedAt']::text[]) AS companions
    FROM audit_events e WHERE e.record_id = c.stable_id AND e.id <> a.id AND e.timestamp >= c.deleted_at
      AND e.action NOT IN ('iphone_sync_pull', 'lab_work_log_sync_pull')
  ) activity ON true
  WHERE c.deleted_at >= $1::timestamptz AND c.deleted_at < $2::timestamptz
    AND ($3::text IS NOT NULL OR $4::text IS NOT NULL)`;

interface Inspection {
  stable_id: string;
  sync_version: number;
  deleted_at: Date;
  audit_id: string | null;
  incident_identity: boolean | null;
  matches_identity: boolean | null;
  untouched_archive: boolean | null;
}

function eligible(row: Inspection) {
  return row.matches_identity && row.untouched_archive;
}

const restoreActor: Actor = { id: "admin-bulk-archive-restore", role: "admin", authMode: "token" };

export async function restoreBulkArchive(pool: Pool, options: RestoreOptions) {
  const params = [options.from, options.to, options.actor ?? null, options.device ?? null];
  const { rows } = await pool.query<Inspection>(inspectTombstones + " ORDER BY c.deleted_at, c.stable_id", params);
  const allIds = new Set(rows.map(row => row.stable_id));
  const matched = new Set(rows.filter(row => row.matches_identity).map(row => row.stable_id));
  const candidates = rows.filter(eligible);
  const candidateIds = new Set(candidates.map(row => row.stable_id));
  const reviewed = options.ids && new Set(options.ids);
  const selected = reviewed ? candidates.filter(row => reviewed.has(row.stable_id)) : candidates;

  // The reports have no physical-device or session key. Even adjacent archives
  // with one account ID can be interleaved. Include activity from that client
  // under other actors when both filters were supplied.
  // A partial restore removes a tombstone. Its atomic archive audit still
  // records the deletion time and must continue to flag an outlying survivor.
  const tagged = await pool.query<Pick<Inspection, "stable_id" | "deleted_at">>(`
    SELECT record_id AS stable_id, timestamp AS deleted_at FROM audit_events
    WHERE action = 'iphone_sync_archive' AND source_client = 'iphone-sync'
      AND timestamp >= $1::timestamptz AND timestamp < $2::timestamptz
      AND EXISTS (SELECT 1 FROM unnest(changed_fields) field WHERE field LIKE 'syncVersion:_%')
      AND CASE WHEN $4::text IS NULL THEN actor_id = $3
               ELSE ('clientId:' || $4) = ANY(changed_fields) END`, params);
  const activity = [...rows.filter(row => row.incident_identity), ...tagged.rows]
    .sort((a, b) => a.deleted_at.getTime() - b.deleted_at.getTime());
  const ambiguity: string[] = [];
  if (new Set(activity.map(row => row.stable_id)).size > 1) ambiguity.push("possibleOverlappingSessions");
  if (activity.some((row, i) => i > 0 && row.deleted_at.getTime() - activity[i - 1].deleted_at.getTime() > 30_000)) {
    ambiguity.push("separateBursts");
  }
  const unavailableIds = options.ids?.filter(id => !candidateIds.has(id)) ?? [];
  const refused = options.apply && (unavailableIds.length > 0 || (selected.length > 0 && ambiguity.length > 0 && !reviewed));
  const report = {
    eligible: selected.length, restored: 0, skipped: 0, conflicts: 0, timedOut: 0, refused, ambiguity,
    candidateIds: [...candidateIds], unmatchedIds: [...allIds].filter(id => !matched.has(id)),
    excludedIds: [...matched].filter(id => !candidateIds.has(id)), unavailableIds
  };
  if (!options.apply || refused) return report;
  const store = new PostgresCaseStore("", pool);
  const service = new CDLCaseService(store);
  for (const row of selected) {
    try {
      const restored = await store.restoreIfEligible(row.stable_id, async connection => {
        const check = await connection.query(inspectTombstones + " AND c.stable_id = $5 AND c.sync_version = $6 AND a.id = $7",
          [...params, row.stable_id, row.sync_version, row.audit_id]);
        if (!check.rows.some(item => item.matches_identity && item.untouched_archive)) return false;
        await service.unarchiveCase(row.stable_id, row.sync_version, restoreActor);
        return true;
      });
      if (restored) report.restored++;
      else report.skipped++;
    } catch (error) {
      const code = (error as { code?: string }).code;
      if (code === "57014" || code === "25P03") report.timedOut++;
      else if (error instanceof SyncConflictError || code === "40001" || code === "55P03" || code === "40P01") report.conflicts++;
      else if (error instanceof NotFoundError) report.skipped++;
      else throw error;
    }
  }
  return report;
}

const usage = "Supply --from and --to with explicit time zones and --actor or --device (reported client ID shared by phones on an account). " +
  "The default dry run lists case IDs. Use --ids-file PATH (one reviewed case UUID per line) for ambiguous selections. Add --apply to restore.";

export async function main(args: string[]): Promise<number> {
  if (args.length === 1 && args[0] === "--help") {
    console.log(usage);
    return 0;
  }
  let options: RestoreOptions;
  try {
    options = parseRestoreArgs(args);
  } catch {
    console.error(usage);
    return 2;
  }
  if (!process.env.DATABASE_URL) {
    console.error("DATABASE_URL is required.");
    return 2;
  }
  const pool = createPostgresPool({
    connectionString: process.env.DATABASE_URL,
    ssl: process.env.PGSSLMODE === "require" ? { rejectUnauthorized: true } : undefined
  });
  try {
    const report = await restoreBulkArchive(pool, options);
    console.log(JSON.stringify(report));
    return report.refused || report.skipped || report.conflicts || report.timedOut || report.unavailableIds.length ? 1 : 0;
  } finally {
    await pool.end();
  }
}

export function runRestoreCli(): void {
  main(process.argv.slice(2)).then(code => { process.exitCode = code; }).catch(() => {
    console.error("Bulk restore failed. Run the dry run again to inspect the remaining cases.");
    process.exitCode = 1;
  });
}

if (require.main === module) runRestoreCli();
