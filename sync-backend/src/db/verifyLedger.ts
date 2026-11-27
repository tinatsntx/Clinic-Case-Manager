import { createHash } from "node:crypto";
import { verifyMigrationLedgerReadOnly } from "./migrate";

const verifierOptions = [
  "connectionTimeoutMillis", "query_timeout", "statement_timeout", "lock_timeout",
  "idle_in_transaction_session_timeout", "keepAlive", "keepAliveInitialDelayMillis"
];

async function verifyLedgerCli(): Promise<void> {
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    console.error("matched=0 pending=0 mismatch=database_url_required");
    process.exitCode = 1;
    return;
  }

  try {
    const url = new URL(databaseUrl);
    if (!["postgres:", "postgresql:"].includes(url.protocol) || !url.hostname ||
        url.pathname.length <= 1 || url.searchParams.has("host") || url.searchParams.has("port") ||
        url.searchParams.has("options")) {
      throw new Error("Invalid verifier database URL");
    }
    // Keep the verifier's timeouts and keepalive authoritative over URI defaults.
    for (const option of verifierOptions) url.searchParams.delete(option);

    // An explicit port keeps PGPORT from changing the fingerprinted target.
    url.port ||= "5432";
    const endpoint = JSON.stringify([
      decodeURIComponent(url.hostname).toLowerCase(), url.port, decodeURI(url.pathname.slice(1))
    ]);
    const target = createHash("sha256").update(endpoint).digest("hex");
    const result = await verifyMigrationLedgerReadOnly(url.href);
    const counts = `matched=${result.matched} pending=${result.pending} target=sha256:${target}`;
    if (result.mismatch) {
      console.error(`${counts} mismatch=${result.mismatch}`);
      process.exitCode = 1;
    } else {
      console.log(counts);
    }
  } catch {
    console.error("matched=0 pending=0 mismatch=verification_failed");
    process.exitCode = 1;
  }
}

if (require.main === module) {
  void verifyLedgerCli();
}
