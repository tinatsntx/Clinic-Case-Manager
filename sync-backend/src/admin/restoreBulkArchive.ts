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
  apply: boolean;
}

export function parseRestoreArgs(args: string[]): RestoreOptions {
  const { values, tokens } = parseArgs({ args, tokens: true, options: {
    from: { type: "string" }, to: { type: "string" }, actor: { type: "string" },
    device: { type: "string" }, apply: { type: "boolean" }
  } });
  const names = tokens.flatMap(token => token.kind === "option" ? [token.name] : []);
  const { from, to, actor, device } = values;
  if (new Set(names).size !== names.length || !from || !to ||
      ![from, to].every(t => offsetDatetimeStringSchema.safeParse(t).success && !/\.\d{4}/u.test(t)) ||
      !(Date.parse(from) < Date.parse(to)) || (!actor && !device) ||
      [actor, device].some(id => id !== undefined && (!id.trim() || id !== id.trim() || id.length > 160 || id.startsWith("--")))) {
    throw new Error("invalid_restore_options");
  }
  return { from, to, actor, device, apply: values.apply === true };
}

// Older builds emitted the iphone archive audit after the case write and a separate
// soft_delete audit. Their retained case source_device_id is not proof of the archiving phone.
const eligible = `
  FROM cdl_cases c
  WHERE c.deleted_at >= $1::timestamptz AND c.deleted_at < $2::timestamptz
    AND ($3::text IS NOT NULL OR $4::text IS NOT NULL)
    AND c.updated_at = c.deleted_at
    AND EXISTS (
      SELECT 1 FROM audit_events a WHERE a.record_id = c.stable_id
        AND a.action = 'iphone_sync_archive' AND a.source_client = 'iphone-sync'
        AND a.timestamp >= c.deleted_at AND a.timestamp < $2::timestamptz
        AND a.actor_id = c.updated_by_user_id
        AND ($3::text IS NULL OR a.actor_id = $3)
        AND ($4::text IS NULL OR ('clientId:' || $4) = ANY(a.changed_fields))
        AND NOT EXISTS (
          SELECT 1 FROM audit_events later WHERE later.record_id = c.stable_id
            AND later.id <> a.id AND later.timestamp >= c.deleted_at
            AND later.action NOT IN ('iphone_sync_pull', 'lab_work_log_sync_pull')
            AND NOT (later.action = 'soft_delete' AND later.actor_id = a.actor_id
              AND a.changed_fields = ARRAY['deletedAt']::text[] AND later.timestamp <= a.timestamp)
        )
    )`;

const restoreActor: Actor = { id: "admin-bulk-archive-restore", role: "admin", authMode: "token" };

export async function restoreBulkArchive(pool: Pool, options: RestoreOptions) {
  const params = [options.from, options.to, options.actor ?? null, options.device ?? null];
  const counts = { eligible: 0, restored: 0, skipped: 0, conflicts: 0 };
  if (!options.apply) {
    const result = await pool.query("SELECT count(*)::int AS count " + eligible, params);
    counts.eligible = result.rows[0].count;
    return counts;
  }
  const candidates = await pool.query<{ stable_id: string; sync_version: number }>(
    "SELECT c.stable_id, c.sync_version " + eligible + " ORDER BY c.stable_id", params
  );
  counts.eligible = candidates.rowCount ?? 0;
  const store = new PostgresCaseStore("", pool);
  const service = new CDLCaseService(store);
  for (const row of candidates.rows) {
    try {
      const restored = await store.restoreIfEligible(row.stable_id, async connection => {
        const check = await connection.query("SELECT 1 " + eligible + " AND c.stable_id = $5 AND c.sync_version = $6",
          [...params, row.stable_id, row.sync_version]);
        if (!check.rows.length) return false;
        await service.unarchiveCase(row.stable_id, row.sync_version, restoreActor);
        return true;
      });
      if (restored) counts.restored++;
      else counts.skipped++;
    } catch (error) {
      const code = (error as { code?: string }).code;
      if (error instanceof SyncConflictError || code === "40001" || code === "55P03" || code === "40P01") counts.conflicts++;
      else if (error instanceof NotFoundError) counts.skipped++;
      else throw error;
    }
  }
  return counts;
}

export async function main(args: string[]): Promise<number> {
  let options: RestoreOptions;
  try {
    options = parseRestoreArgs(args);
  } catch {
    console.error("Supply --from and --to with explicit time zones and --actor or --device. Add --apply to restore.");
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
    const counts = await restoreBulkArchive(pool, options);
    console.log(JSON.stringify(counts));
    return counts.skipped || counts.conflicts ? 1 : 0;
  } finally {
    await pool.end();
  }
}

export function runRestoreCli(): void {
  main(process.argv.slice(2)).then(code => { process.exitCode = code; }).catch(() => {
    console.error("Bulk restore failed. Run the dry run again to count remaining eligible cases.");
    process.exitCode = 1;
  });
}

if (require.main === module) runRestoreCli();
