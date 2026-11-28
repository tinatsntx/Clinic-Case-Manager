import { Pool, type PoolConfig } from "pg";
import { failureMetadata, writeBoundedFailure } from "../observability/failureCodes";

type PoolFailureLogger = (metadata: ReturnType<typeof failureMetadata>) => void;

export function createPostgresPool(config: PoolConfig, logFailure?: PoolFailureLogger): Pool {
  const pool = new Pool(config);
  pool.on("error", () => {
    if (logFailure) {
      logFailure(failureMetadata("database_pool_error"));
    } else {
      writeBoundedFailure("database_pool_error");
    }
  });
  return pool;
}
