import type { FastifyBaseLogger } from "fastify";
import { failureMetadata } from "../observability/failureCodes";
import { createReadOnlyMigrationLedgerVerifier } from "./migrate";
import { createPostgresPool } from "./pool";

type ReadinessFailure = "database_unavailable" | "schema_behind";
const probeTimeoutMs = 2_000;
const cacheDurationMs = 5_000;

export function createPostgresReadinessCheck(databaseUrl: string, log: FastifyBaseLogger) {
  const pool = createPostgresPool({
    connectionString: databaseUrl,
    ssl: process.env.PGSSLMODE === "require" ? { rejectUnauthorized: true } : undefined,
    max: 1,
    connectionTimeoutMillis: probeTimeoutMs,
    query_timeout: probeTimeoutMs,
    statement_timeout: probeTimeoutMs,
    idle_in_transaction_session_timeout: probeTimeoutMs
  }, (metadata) => log.error(metadata));

  let verify: ReturnType<typeof createReadOnlyMigrationLedgerVerifier> | undefined;
  try {
    verify = createReadOnlyMigrationLedgerVerifier();
  } catch {
    // An invalid release manifest is a readiness failure, independent of liveness.
  }

  async function probe(): Promise<ReadinessFailure | undefined> {
    if (!verify) return "schema_behind";
    const result = await verify(() => pool.connect(), (client) => client.query("SELECT 1"));
    if (result.mismatch === "verification_failed") return "database_unavailable";
    if (result.mismatch || result.pending > 0) return "schema_behind";
  }

  let cached: { failure: ReadinessFailure | undefined; expiresAt: number } | undefined;
  let inFlight: Promise<ReadinessFailure | undefined> | undefined;
  return {
    async check(): Promise<ReadinessFailure | undefined> {
      if (inFlight) return inFlight;
      if (cached && cached.expiresAt > performance.now()) return cached.failure;

      let timer: ReturnType<typeof setTimeout> | undefined;
      const timeout = new Promise<"database_unavailable">((resolve) => {
        timer = setTimeout(() => resolve("database_unavailable"), probeTimeoutMs);
      });
      const pending = probe();
      const result = Promise.race([pending, timeout]).then((failure) => {
        clearTimeout(timer);
        cached = { failure, expiresAt: performance.now() + cacheDurationMs };
        if (failure) log.warn(failureMetadata(failure));
        return failure;
      });
      inFlight = result;
      // Keep sharing the timed-out result until the underlying pool operation settles.
      void Promise.allSettled([pending, result]).then(() => {
        inFlight = undefined;
      });
      return result;
    },
    close: () => pool.end()
  };
}
