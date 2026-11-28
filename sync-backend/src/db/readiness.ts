import type { FastifyBaseLogger } from "fastify";
import { failureMetadata } from "../observability/failureCodes";
import { createReadOnlyMigrationLedgerVerifier } from "./migrate";
import { createPostgresPool } from "./pool";

type ReadinessStatus =
  | "database_unavailable"
  | "schema_behind"
  | "schema_mismatch"
  | "release_manifest_invalid"
  | "schema_ahead"
  | undefined;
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
    verify = createReadOnlyMigrationLedgerVerifier(undefined, { allowAhead: true });
  } catch {
    log.error(failureMetadata("release_manifest_invalid"));
  }

  async function probe(verify: ReturnType<typeof createReadOnlyMigrationLedgerVerifier>): Promise<ReadinessStatus> {
    const result = await verify(() => pool.connect(), (client) => client.query("SELECT 1"));
    if (result.mismatch === "verification_failed") return "database_unavailable";
    // An interior gap is an invalid ledger: `npm run migrate` cannot fill it, so it is never "behind".
    if (result.mismatch) return "schema_mismatch";
    if (result.pending > 0) return "schema_behind";
    if (result.ahead) return "schema_ahead";
  }

  let cached: { status: ReadinessStatus; expiresAt: number } | undefined;
  let inFlight: Promise<ReadinessStatus> | undefined;
  return {
    async check(): Promise<ReadinessStatus> {
      if (!verify) return "release_manifest_invalid";
      if (inFlight) return inFlight;
      if (cached && cached.expiresAt > performance.now()) return cached.status;

      let timer: ReturnType<typeof setTimeout> | undefined;
      const timeout = new Promise<"database_unavailable">((resolve) => {
        timer = setTimeout(() => resolve("database_unavailable"), probeTimeoutMs);
      });
      const pending = probe(verify);
      const result = Promise.race([pending, timeout]).then((status) => {
        clearTimeout(timer);
        cached = { status, expiresAt: performance.now() + cacheDurationMs };
        if (status && status !== "schema_ahead") log.warn(failureMetadata(status));
        return status;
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
