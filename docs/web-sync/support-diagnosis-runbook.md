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

## iPhone write containment

Deploy the case archive breaker and iPhone containment together. Start with device-record push advertisement off, the minimum build unset and the account freeze list empty.

| Environment setting | Default | Accepted values |
| --- | --- | --- |
| `DEVICE_RECORD_PUSH_ADVERTISED` | Off | `true`, `false`, `1`, or `0`, ignoring case and surrounding whitespace |
| `IPHONE_MIN_WRITE_BUILD` | Unset | A positive base-10 integer up to `9007199254740991` |
| `IPHONE_FROZEN_ACTOR_IDS` | Empty | A JSON array of exact, case-sensitive authenticated actor IDs, for example `["synthetic-operator"]` |
| `DOCTOR_CONTACT_AUTHORITY_FEED_ENABLED` | Off | `true`, `false`, `1`, or `0`. Also requires `DOCTOR_CONTACT_SYNC_ENABLED` |

Blank settings use their defaults. Invalid settings prevent startup. Apply the same settings to every API instance, restart and drain instances with the old settings before relying on a hold. The startup log records the configured device-push flag, minimum build and frozen actor count. Keep the actor IDs in the environment and share only the count in support evidence.

Keep `DOCTOR_CONTACT_AUTHORITY_FEED_ENABLED` off. While it is off, `GET`, `PUT` and `DELETE /v1/doctor-contacts` return HTTP 404 `not_found`, as on production `7ce4d0bd`, which has no such route. This holds even with `DOCTOR_CONTACT_SYNC_ENABLED` on. Builds up to 677 read that feed with no marker check, and can remove or replace doctor contacts held only on the phone. Turn it on only after contact reconciliation is explicitly approved.

Also hold `CLINIC_SETTINGS_SYNC_ENABLED=false` for this rollout.
- Production `7ce4d0bd` has no `GET /v1/settings/clinic`.
- Builds up to 677 store authoritative clinic settings from it with no marker check. They replace the effective turnaround rules and lab choices, and can override or clear pan colors.
- Before release, verify the serving environment's values for every feature flag, not only the checked-in Blueprint. Confirm that this flag and `DOCTOR_CONTACT_AUTHORITY_FEED_ENABLED` are off.

With advertisement off, the three device lists omit the marker and the matching push routes return HTTP 404 with `error` set to `not_found`. Build 677 treats this as a disabled route and clears the provisional unsent attempt. A 503 on a device push can leave the submitted revision fenced until a full pull reconciles it.

For active routes, HTTP 503 with `error` set to `client_build_unsupported` means the request lacked a valid build at or above the floor. Builds 656–677 send no build header. Set or raise the floor after the integration owner verifies the replacement build and tells Tina. A 503 on case push preserves the queued changes and advances retry/backoff. A dashboard PUT refusal can report the sync as failed after its case sync succeeded. Review projection and command acknowledgement failures are swallowed on 677.

HTTP 503 with `error` set to `account_writes_frozen` means the authenticated actor is frozen, or that at least one account is frozen and the request is a legacy phone-session upload. A session code authenticates an upload but does not identify the uploader. Held uploads leave the session usable until its normal expiry. Verify the hold and resume with a fictional session on isolated staging. Reads, pulls and web desk writes remain available under the iPhone-specific controls.

Before a backend database restore, freeze the affected phone write accounts. Keep them frozen until the epoch-capable backend is serving and the phone has re-baselined. For a faulty guarded phone build, freeze the account and ship a fixed build forward. Keep device-record advertisement off until the Release C gate. The separate `WRITES_PAUSED` switch still governs emergency API-wide maintenance.

## Downtime procedure

**pending Tina D10** — document how staff record and hand off cases during downtime, who owns the records, and how staff reconcile them when writes reopen.

## Monitoring and alerts

**pending Tina D11** — select the monitoring vendor, name the primary and backup responder, and specify the alert channel and log access. Record Tina's decision on client IP logging and approval before any production blueprint health-check change.

Monitor `/ready` for service availability and use `/health` for process liveness and the release SHA. The readiness response can carry `writesPaused: true` during maintenance while its HTTP status still reflects database and schema readiness.
