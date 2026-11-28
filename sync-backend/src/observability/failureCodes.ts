import { writeSync } from "node:fs";

const failureContext = Object.freeze({
  unexpected_error: { component: "api", operation: "handle_request" },
  framework_error: { component: "http", operation: "serve_request" },
  support_failure_drill: { component: "support", operation: "failure_drill" },
  authentication_rejected: { component: "auth", operation: "authenticate" },
  identity_provider_unavailable: { component: "auth", operation: "authenticate" },
  improvement_retention_maintenance_failure: { component: "improvement", operation: "retention_maintenance" },
  cdl_sync_fence_lag: { component: "cdl_sync", operation: "observe_fence" },
  cdl_sync_pull_failed: { component: "cdl_sync", operation: "pull" },
  cdl_sync_push_failed: { component: "cdl_sync", operation: "push" },
  cdl_sync_dashboard_read_failed: { component: "cdl_sync", operation: "read_dashboard" },
  cdl_sync_dashboard_write_failed: { component: "cdl_sync", operation: "write_dashboard" },
  cdl_sync_feed_future_rows: { component: "cdl_sync", operation: "check_feed" },
  cdl_sync_feed_status_unavailable: { component: "cdl_sync", operation: "check_feed" },
  server_closing: { component: "server", operation: "serve_request" },
  database_unavailable: { component: "database", operation: "check_readiness" },
  schema_behind: { component: "database", operation: "check_readiness" },
  schema_mismatch: { component: "database", operation: "check_readiness" },
  release_manifest_invalid: { component: "database", operation: "check_readiness" },
  database_pool_error: { component: "database", operation: "pool" },
  database_client_error: { component: "database", operation: "pool" },
  process_uncaught_exception: { component: "server", operation: "run" },
  process_unhandled_rejection: { component: "server", operation: "run" },
  shutdown_failed: { component: "server", operation: "shutdown" },
  shutdown_timeout: { component: "server", operation: "shutdown" },
  startup_failed: { component: "server", operation: "start" },
  support_drill_forbidden: { component: "server", operation: "start" },
  writes_pause_invalid: { component: "server", operation: "start" },
  migration_failed: { component: "database", operation: "migrate" },
  migration_connection_failed: { component: "database", operation: "migrate" },
  migration_ledger_mismatch: { component: "database", operation: "migrate" },
  migration_database_url_required: { component: "database", operation: "migrate" },
  migration_invalid_arguments: { component: "database", operation: "migrate" },
  seed_failed: { component: "database", operation: "seed" },
  seed_database_url_required: { component: "database", operation: "seed" }
} as const);

export type FailureCode = keyof typeof failureContext;

export function failureMetadata(failureCode: FailureCode) {
  return { ...failureContext[failureCode], failureCode };
}

export function isFailureCode(value: unknown): value is FailureCode {
  return typeof value === "string" && Object.hasOwn(failureContext, value);
}

export class OperationalFailure extends Error {
  constructor(readonly failureCode: FailureCode, options?: ErrorOptions) {
    super(failureCode, options);
  }
}

export function exitWithFailure(failureCode: FailureCode): never {
  try {
    writeSync(2, JSON.stringify(failureMetadata(failureCode)) + "\n");
  } finally {
    process.exit(1);
  }
}

export function writeBoundedFailure(failureCode: FailureCode): void {
  console.error(JSON.stringify(failureMetadata(failureCode)));
}

export function writeCliFailure(failureCode: FailureCode): void {
  writeBoundedFailure(failureCode);
  process.exitCode = 1;
}
