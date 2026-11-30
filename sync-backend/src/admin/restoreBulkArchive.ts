import { readFileSync, writeFileSync } from "node:fs";
import { parseArgs } from "node:util";
import type { Pool } from "pg";
import { createPostgresPool } from "../db/pool";
import { PostgresCaseStore } from "../db/postgres";
import { CDLCaseService, NotFoundError, SyncConflictError } from "../services/cdlCaseService";
import type { Actor } from "../types";
import { offsetDatetimeStringSchema } from "../validation/offsetDatetime";

interface Filters {
  from: string;
  to: string;
  actor?: string;
  device?: string;
}

type RestoreOptions = Filters & (
  | { apply: false; ids?: string[]; out?: string }
  | { apply: true; ids: string[] }
);

function readIds(path: string): string[] {
  const contents = readFileSync(path, "utf8").replace(/^\uFEFF/u, "").trim();
  // Existing reviewed files may contain one UUID per line.
  const values: unknown = contents.startsWith("[") ? JSON.parse(contents) : contents.split(/\r?\n/u);
  const uuid = /^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/iu;
  if (!Array.isArray(values) || !values.every(id => typeof id === "string" && uuid.test(id))) {
    throw new Error("invalid_ids_file");
  }
  const ids = values.map((id: string) => id.toLowerCase());
  if (new Set(ids).size !== ids.length) throw new Error("invalid_ids_file");
  return ids;
}

export function parseRestoreArgs(args: string[]): RestoreOptions {
  const { values, tokens } = parseArgs({ args, tokens: true, options: {
    from: { type: "string" }, to: { type: "string" }, actor: { type: "string" },
    device: { type: "string" }, "ids-file": { type: "string" }, out: { type: "string" }, apply: { type: "boolean" }
  } });
  const names = tokens.flatMap(token => token.kind === "option" ? [token.name] : []);
  const { from, to, actor, device, out } = values;
  if (new Set(names).size !== names.length || !from || !to ||
      ![from, to].every(t => offsetDatetimeStringSchema.safeParse(t).success && !/\.\d{4}/u.test(t)) ||
      !(Date.parse(from) < Date.parse(to)) || (!actor && !device) ||
      [actor, device].some(id => id !== undefined && (!id.trim() || id !== id.trim() || id.length > 160 || id.startsWith("--"))) ||
      (out !== undefined && (!out.trim() || values.apply))) {
    throw new Error("invalid_restore_options");
  }
  const ids = values["ids-file"] === undefined ? undefined : readIds(values["ids-file"]);
  if (values.apply) {
    if (!ids) throw new Error("ids_file_required");
    return { from, to, actor, device, apply: true, ids };
  }
  return { from, to, actor, device, apply: false, ids, out };
}

const evidenceClasses = ["version_evidence_ok", "legacy_no_version_evidence", "ambiguous",
  "edited_after_archive", "unmatched_tombstone"] as const;
type Evidence = typeof evidenceClasses[number];
type SkipReason = Exclude<Evidence, "version_evidence_ok"> | "not_tombstoned" | "outside_window" |
  "not_found" | "timeout" | "conflict";

// Both modes classify the same evidence. A competing transition counts even if its
// actor or reported client differs. A timestamp tie cannot establish write order.
const inspectCase = `
  SELECT c.stable_id, c.sync_version, CASE
    WHEN c.deleted_at IS NULL THEN 'not_tombstoned'
    WHEN c.deleted_at < $1::timestamptz OR c.deleted_at >= $2::timestamptz THEN 'outside_window'
    WHEN a.id IS NULL THEN 'unmatched_tombstone'
    WHEN EXISTS (
      SELECT 1 FROM audit_events e WHERE e.record_id = c.stable_id AND e.id <> a.id
        AND e.action IN ('iphone_sync_archive', 'soft_delete', 'soft_restore')
        AND e.timestamp >= LEAST($1::timestamptz, c.deleted_at - interval '3 minutes')
    ) THEN 'ambiguous'
    WHEN NOT EXISTS (SELECT 1 FROM unnest(a.changed_fields) f WHERE f LIKE 'syncVersion:%')
      THEN 'legacy_no_version_evidence'
    WHEN c.updated_at <> c.deleted_at OR a.actor_id IS DISTINCT FROM c.updated_by_user_id
      OR NOT (a.changed_fields @> ARRAY['syncVersion:' || c.sync_version])
      OR EXISTS (SELECT 1 FROM audit_events e WHERE e.record_id = c.stable_id AND e.id <> a.id
        AND e.timestamp >= a.timestamp AND e.action NOT IN ('iphone_sync_pull', 'lab_work_log_sync_pull'))
      THEN 'edited_after_archive'
    WHEN a.timestamp = c.deleted_at AND c.base_sync_version = c.sync_version - 1
      AND cardinality(a.changed_fields) = 4
      AND a.changed_fields @> ARRAY['deletedAt', 'baseSyncVersion:' || c.base_sync_version]
      AND EXISTS (SELECT 1 FROM unnest(a.changed_fields) f WHERE f LIKE 'clientId:_%')
      THEN 'version_evidence_ok'
    ELSE 'unmatched_tombstone'
  END AS evidence
  FROM cdl_cases c
  LEFT JOIN LATERAL (
    SELECT id, timestamp, actor_id, changed_fields FROM audit_events
    WHERE record_id = c.stable_id AND action = 'iphone_sync_archive' AND source_client = 'iphone-sync'
      AND timestamp BETWEEN c.deleted_at AND c.deleted_at + interval '3 minutes'
      AND ($3::text IS NOT NULL OR $4::text IS NOT NULL)
      AND ($3::text IS NULL OR actor_id = $3)
      AND ($4::text IS NULL OR ('clientId:' || $4) = ANY(changed_fields))
    ORDER BY timestamp, id LIMIT 1
  ) a ON true`;

function filterParams(options: Filters) {
  return [options.from, options.to, options.actor ?? null, options.device ?? null];
}

export async function discoverBulkArchive(pool: Pool, options: Filters & { ids?: string[] }) {
  const { rows } = await pool.query<{ stable_id: string; evidence: Evidence }>(inspectCase + `
    WHERE c.deleted_at >= $1 AND c.deleted_at < $2 AND ($5::uuid[] IS NULL OR c.stable_id = ANY($5))
    ORDER BY c.stable_id`, [...filterParams(options), options.ids ?? null]);
  const ids: Record<Evidence, string[]> = {
    version_evidence_ok: [], legacy_no_version_evidence: [], ambiguous: [], edited_after_archive: [], unmatched_tombstone: []
  };
  for (const row of rows) ids[row.evidence].push(row.stable_id);
  const counts = Object.fromEntries(evidenceClasses.map(key => [key, ids[key].length]));
  return { counts, ids };
}

const restoreActor: Actor = { id: "admin-bulk-archive-restore", role: "admin", authMode: "token" };

export async function applyBulkArchive(pool: Pool, options: Filters & { ids: string[] }) {
  const store = new PostgresCaseStore("", pool);
  const service = new CDLCaseService(store);
  const params = filterParams(options);
  const report = { requested: options.ids.length, restored: 0, skipped: 0, timedOut: 0, conflicts: 0,
    skippedIds: [] as { id: string; reason: SkipReason }[] };
  for (const id of options.ids) {
    let reason: SkipReason | undefined;
    try {
      reason = await store.restoreIfEligible(id, async connection => {
        const { rows: [row] } = await connection.query(inspectCase + " WHERE c.stable_id = $5", [...params, id]);
        if (!row) return "not_found";
        const evidence = row.evidence as Evidence | "not_tombstoned" | "outside_window";
        if (evidence !== "version_evidence_ok") return evidence;
        await service.unarchiveCase(id, Number(row.sync_version), restoreActor);
      });
    } catch (error) {
      const code = (error as { code?: string }).code;
      if (code === "57014" || code === "25P03") {
        report.timedOut++;
        reason = "timeout";
      } else if (error instanceof SyncConflictError || code === "40001" || code === "55P03" || code === "40P01") {
        report.conflicts++;
        reason = "conflict";
      } else if (error instanceof NotFoundError) reason = "not_found";
      else throw error;
    }
    if (reason) {
      report.skipped++;
      report.skippedIds.push({ id, reason });
    } else report.restored++;
  }
  return report;
}

const usage = "Supply --from and --to with explicit time zones and --actor or --device (reported client ID). " +
  "Discovery lists case IDs by evidence. Use --out ids.json to export eligible IDs for review. " +
  "--apply requires --ids-file PATH containing the reviewed UUIDs.";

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
    if (options.apply) {
      const report = await applyBulkArchive(pool, options);
      console.log(JSON.stringify(report));
      return report.skipped > 0 ? 1 : 0;
    }
    const report = await discoverBulkArchive(pool, options);
    console.log(JSON.stringify(report));
    if (options.out) {
      writeFileSync(options.out, JSON.stringify(report.ids.version_evidence_ok, null, 2) + "\n", { flag: "wx", mode: 0o600 });
    }
    return 0;
  } finally {
    await pool.end();
  }
}

export function runRestoreCli(args: string[]): void {
  main(args).then(code => { process.exitCode = code; }).catch((error: NodeJS.ErrnoException) => {
    console.error(error.code === "EEXIST" ? "The --out file already exists. Choose a new path." :
      "Bulk restore failed. Repeat discovery to inspect the remaining cases.");
    process.exitCode = 1;
  });
}

if (require.main === module) runRestoreCli(process.argv.slice(2));
