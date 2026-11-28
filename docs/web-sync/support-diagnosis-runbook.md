# Support diagnosis runbook

## Trace a staff support reference

1. Ask staff for the time of the error and the details from **Copy support details** (WEB-13). The on-screen reference shows the first eight characters. Clipboard fallback displays the full request ID and the failure code when present. Share only those bounded details and the error time through the approved support channel.
2. In the affected backend's logs, filter on the full UUID in `reqId` around that time. The API response exposes the same ID in `X-Request-Id` and, on an internal failure, in the response body as `requestId`. Use the incoming and completed records to confirm the route template and status.
3. Read the failure record's `operation`, `component`, `buildCommit` and `failureCode`. Use the code table below and the release SHA to identify the owning component and release. Process and database lifecycle records can carry a failure code without a request ID. If the error has no failure code, use any correlated request records and the HTTP status.

## Closed failure codes

The backend [failure-code registry](../../sync-backend/src/observability/failureCodes.ts) defines each code and its fixed log fields.

| Failure code | Component | Operation |
| --- | --- | --- |
| `unexpected_error` | `api` | `handle_request` |
| `framework_error` | `http` | `serve_request` |
| `support_failure_drill` | `support` | `failure_drill` |
| `authentication_rejected` | `auth` | `authenticate` |
| `identity_provider_unavailable` | `auth` | `authenticate` |
| `improvement_retention_maintenance_failure` | `improvement` | `retention_maintenance` |
| `cdl_sync_fence_lag` | `cdl_sync` | `observe_fence` |
| `cdl_sync_pull_failed` | `cdl_sync` | `pull` |
| `cdl_sync_push_failed` | `cdl_sync` | `push` |
| `cdl_sync_dashboard_read_failed` | `cdl_sync` | `read_dashboard` |
| `cdl_sync_dashboard_write_failed` | `cdl_sync` | `write_dashboard` |
| `cdl_sync_feed_future_rows` | `cdl_sync` | `check_feed` |
| `cdl_sync_feed_status_unavailable` | `cdl_sync` | `check_feed` |
| `server_closing` | `server` | `serve_request` |
| `database_unavailable` | `database` | `check_readiness` |
| `schema_behind` | `database` | `check_readiness` |
| `schema_mismatch` | `database` | `check_readiness` |
| `release_manifest_invalid` | `database` | `check_readiness` |
| `database_pool_error` | `database` | `pool` |
| `database_client_error` | `database` | `pool` |
| `process_uncaught_exception` | `server` | `run` |
| `process_unhandled_rejection` | `server` | `run` |
| `shutdown_failed` | `server` | `shutdown` |
| `shutdown_timeout` | `server` | `shutdown` |
| `startup_failed` | `server` | `start` |
| `support_drill_forbidden` | `server` | `start` |
| `writes_pause_invalid` | `server` | `start` |
| `migration_failed` | `database` | `migrate` |
| `migration_connection_failed` | `database` | `migrate` |
| `migration_ledger_mismatch` | `database` | `migrate` |
| `migration_database_url_required` | `database` | `migrate` |
| `migration_invalid_arguments` | `database` | `migrate` |
| `seed_failed` | `database` | `seed` |
| `seed_database_url_required` | `database` | `seed` |

## Synthetic failure drill

Run the drill only on isolated synthetic staging or in the clinic CI log exercise. The practice copy shares a production web origin, so it is outside the drill's isolation boundary. Set `SUPPORT_FAILURE_DRILL_ENABLED=true` and restart the isolated instance with its release SHA configured. The route is disabled by default. Startup rejects an ineligible target with `support_drill_forbidden`.

With writes open and an admin identity, send `POST /v1/support/failure-drill`. Expect HTTP 500 with `error: "internal_server_error"`, a request UUID, and `failureCode: "support_failure_drill"`. Match the response ID against exactly one bounded error record with `component: "support"`, `operation: "failure_drill"` and the test build's `buildCommit`. Confirm that fictional patient and credential markers are absent from captured logs and any delivered alert. Unset the flag and restart when finished.

## Pause and resume writes

- **pending Tina D10** — name the operators authorized to pause and resume writes, and designate their backups.
- To pause, set `WRITES_PAUSED=true` in every backend instance's environment. Disable startup migrations and synthetic seeding on those instances. Start or restart them with that environment and drain or stop the old instances and other writers before any maintenance. Hosted environment changes require a restart. Check every serving instance at `/health` and `/ready` for `writesPaused: true`. Confirm a synthetic mutation returns HTTP 503 with `{"error":"writes_paused"}`.
- While paused, request handlers perform no database writes. Case sync pulls skip their audit insert, and improvement config reads skip config initialization and canary assignment writes. Those reads and the admin feed-status check remain available subject to usual auth and readiness checks. The audited export and import-session status, which can persist expiry, return `writes_paused`. Existing sessions can retry their writes after reopening.
- To resume, unset the flag or set `WRITES_PAUSED=false`, restart every serving instance, and verify readiness and the absence of the pause marker. The accepted values are `true`, `false`, `1`, and `0`, with whitespace and case ignored. An invalid value blocks startup with `writes_pause_invalid`. Both production checks report the pause status and fail if writes are paused or the value is invalid. Verify a fictional write on the isolated rehearsal instance before reopening the clinic workflow.
- For a restore, follow the [restore sequence](database-backup-restore-drill.md#case-sync-after-restore). Verify the pause on all instances and drain writers before invoking `node dist/admin/rebaselineSyncFeedAfterRestore.js --confirm-writes-paused`. The command is a separate maintenance writer. The explicit confirmation attests to the operational pause and remains required.

## Downtime procedure

**pending Tina D10** — document how staff record and hand off cases during downtime, who owns the records, and how staff reconcile them when writes reopen.

## Monitoring and alerts

**pending Tina D11** — select the monitoring vendor, name the primary and backup responder, and specify the alert channel and log access. Record Tina's decision on client IP logging and approval before any production blueprint health-check change.

Monitor `/ready` for service availability and use `/health` for process liveness and the release SHA. The readiness response can carry `writesPaused: true` during maintenance while its HTTP status still reflects database and schema readiness.
