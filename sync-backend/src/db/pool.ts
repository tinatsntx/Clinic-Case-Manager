import { Pool, type PoolConfig } from "pg";
import { failureMetadata, writeBoundedFailure, type FailureCode } from "../observability/failureCodes";

type PoolFailureLogger = (metadata: ReturnType<typeof failureMetadata>) => void;

export function createPostgresPool(config: PoolConfig, logFailure?: PoolFailureLogger): Pool {
  const pool = new Pool({
    max: 10,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 5_000,
    keepAlive: true,
    ...config
  });
  function report(failureCode: FailureCode) {
    if (logFailure) {
      logFailure(failureMetadata(failureCode));
    } else {
      writeBoundedFailure(failureCode);
    }
  }
  pool.on("error", () => report("database_pool_error"));
  pool.on("connect", (client) => {
    // pg-pool removes its idle error listener while the client is checked out.
    client.on("error", () => report("database_client_error"));
  });
  return pool;
}
