import { Client } from "pg";
import { SYNC_FEED_COUNT_LIMIT } from "../db/types";

const confirmationFlag = "--confirm-writes-paused";

interface CommandOutput {
  stdout: Pick<NodeJS.WritableStream, "write">;
  stderr: Pick<NodeJS.WritableStream, "write">;
}

function explicitConnectionString(value: string): string | null {
  const url = URL.canParse(value) ? new URL(value) : null;
  if (!url || !["postgres:", "postgresql:"].includes(url.protocol) ||
      !(url.searchParams.getAll("host").at(-1) || url.hostname) || url.pathname.length < 2) {
    return null;
  }
  const sslMode = url.searchParams.getAll("sslmode").at(-1);
  const libpqCompat = url.searchParams.getAll("uselibpqcompat").at(-1) === "true";
  if (!libpqCompat && sslMode && ["prefer", "require", "verify-ca"].includes(sslMode)) {
    // pg treats these aliases as verify-full and otherwise emits a multiline warning.
    url.searchParams.set("sslmode", "verify-full");
    return url.href;
  }
  return value;
}

async function publishRestoreRebaseline(client: Client): Promise<number> {
  await client.query("BEGIN");
  try {
    // Fail fast instead of queueing every case writer behind this lock when writes are not drained.
    await client.query("SET LOCAL lock_timeout = '5s'");
    // Match the case push lock order. Read or write the epoch only after this lock is held.
    await client.query("LOCK TABLE cdl_cases IN SHARE ROW EXCLUSIVE MODE");
    const restamp = await client.query("UPDATE cdl_cases SET sync_xid = pg_current_xact_id()");
    // Older restore targets can predate contact authority. On an expanded
    // schema, restamp both feeds before publishing their common epoch.
    const contactAuthority = await client.query(`SELECT EXISTS (
      SELECT 1 FROM pg_attribute
      WHERE attrelid = to_regclass('public.doctor_contacts')
        AND attname = 'sync_xid' AND NOT attisdropped
    ) AS enabled`);
    if (contactAuthority.rows[0].enabled) {
      await client.query("LOCK TABLE doctor_contacts IN SHARE ROW EXCLUSIVE MODE");
      await client.query("UPDATE doctor_contacts SET sync_xid = pg_current_xact_id()");
    }
    await client.query("INSERT INTO sync_feed_epochs (reason) VALUES ('restore_rebaseline')");
    await client.query("COMMIT");
    return Math.min(restamp.rowCount ?? 0, SYNC_FEED_COUNT_LIMIT);
  } catch (error) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw error;
  }
}

export async function runRebaselineSyncFeedAfterRestore(
  args: readonly string[],
  env: NodeJS.ProcessEnv,
  output: CommandOutput = process
): Promise<number> {
  if (args.length === 0) {
    output.stderr.write("restore_rebaseline_confirmation_required\n");
    return 1;
  }
  if (args.length !== 1 || args[0] !== confirmationFlag) {
    output.stderr.write("restore_rebaseline_invalid_arguments\n");
    return 1;
  }
  const databaseUrl = env.DATABASE_URL?.trim();
  if (!databaseUrl) {
    output.stderr.write("restore_rebaseline_database_url_required\n");
    return 1;
  }

  const connectionString = explicitConnectionString(databaseUrl);
  if (!connectionString) {
    output.stderr.write("restore_rebaseline_invalid_database_url\n");
    return 1;
  }

  let client: Client | undefined;
  try {
    client = new Client({ connectionString, connectionTimeoutMillis: 5_000 });
    // A dropped idle connection can emit an error outside a query. Query failures
    // are reported by the fixed command status below.
    client.on("error", () => {});
    await client.connect();
    const restampedRows = await publishRestoreRebaseline(client);
    output.stdout.write(JSON.stringify({
      status: "restore_rebaseline_complete",
      restampedRows,
      epochsPublished: 1
    }) + "\n");
    return 0;
  } catch (error) {
    // 55P03 lock_not_available: case writes are still in flight, so the write pause is not complete.
    const lockUnavailable = (error as { code?: unknown } | undefined)?.code === "55P03";
    output.stderr.write(lockUnavailable ? "restore_rebaseline_lock_unavailable\n" : "restore_rebaseline_failed\n");
    return 1;
  } finally {
    await client?.end().catch(() => undefined);
  }
}

if (require.main === module) {
  void runRebaselineSyncFeedAfterRestore(process.argv.slice(2), process.env).then((exitCode) => {
    process.exitCode = exitCode;
  });
}
