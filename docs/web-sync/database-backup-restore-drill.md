# Database Backup, Restore, And Migration Rollback Drill

This drill is required before any PHI production pilot for the web sync backend. It is not approval to use the current web sync stack with real clinic data.

Run the drill in this order:

1. Local synthetic database.
2. Synthetic-only staging database.
3. PHI production database rehearsal before go-live, using an isolated restore target and owner signoff.

Keep the iPhone app disconnected during this drill. Enable the sync API only on an isolated synthetic backend when running the BE-12 API verification below. Before any future iPhone connection, export a fresh iPhone `.ccmbackup` and keep the iPhone workflow local-first and offline-capable.

## Scope And Safety Rules

- Use synthetic data only until the owner explicitly approves a PHI production pilot.
- Do not restore into an existing production database.
- The executable drill refuses `NODE_ENV=production` even when a non-PHI confirmation is present.
- `RESTORE_DATABASE_URL` must resolve to a different host/port/database target from `DATABASE_URL`.
- Restore only into an isolated database that is clearly marked drill, dev, test, staging, or synthetic.
- Run the dry run first and review the printed command plan before executing any backup or restore command.
- Use a clearly named maintenance/admin database for create/drop commands, for example `postgres`, `template1`, or a separate drill-marked admin database supplied through `RESTORE_ADMIN_DATABASE_URL`.
- Record the backup file path, retention expectation, restore target database, RPO, RTO, and Owner Signoff fields before declaring any production-like drill complete.
- Do not run the synthetic seed against a database that contains or will contain production PHI.
- Do not print or commit database passwords, connection strings, backups, dumps, screenshots, OCR output, or real patient data.
- Keep `SEED_SYNTHETIC_DATA=false` in PHI production.
- Keep `RUN_MIGRATIONS_ON_START=false` after initial approved setup unless a migration window is explicitly approved.

## Local Synthetic Drill

Create or use a local PostgreSQL database whose name includes `dev`, `test`, `staging`, `synthetic`, or `drill`, for example `ccm_sync_dev`.

From the repository root, start the local stack if needed:

```powershell
docker compose -f docker-compose.web-sync.yml up -d postgres
```

From `sync-backend`, run a dry run first:

```powershell
$env:ALLOW_SYNTHETIC_DB_DRILL="true"
$env:NODE_ENV="development"
$env:DATABASE_URL="postgres://localhost:5433/ccm_sync_dev"
npm run drill:db-restore -- --dry-run
```

The dry run must print `PASS`, safe host/database names, and a command plan. It must not print passwords.

To execute the local drill, install PostgreSQL client tools so `pg_dump`, `pg_restore`, and `psql` are available. Then run the same command without `--dry-run`.

If create/drop database commands need a separate maintenance connection, set `RESTORE_ADMIN_DATABASE_URL` to a local/docker-safe database such as `postgres` or `template1`. If it is omitted, the drill derives the admin connection from `RESTORE_DATABASE_URL` by using the `postgres` database. Dry-run output must show only redacted admin connection details.

If the tools are unavailable, use the printed dry-run command plan manually after installing them. Do not mark the restore drill complete until an actual restore into an isolated database has been verified.

## Backup Or Snapshot Creation

For local/staging PostgreSQL, create a custom-format backup:

```powershell
pg_dump --format=custom --no-owner --no-privileges --file ccm-sync-backup.dump $env:DATABASE_URL
```

For Render or another managed database, also capture a provider snapshot before any migration or PHI pilot. Record:

- Snapshot ID or provider backup identifier.
- Backup timestamp.
- Database name.
- Environment name.
- Operator.
- Whether PITR is enabled.

Do not store backup files in this repository.

## Restore Into Isolated Database

Restore into a separate database, not the source database:

```powershell
$env:RESTORE_DATABASE_URL="postgres://localhost:5433/ccm_sync_dev_restore_drill"
createdb ccm_sync_dev_restore_drill
pg_restore --dbname $env:RESTORE_DATABASE_URL --clean --if-exists --no-owner ccm-sync-backup.dump
```

If using `psql` instead of `createdb`, connect to a maintenance database and create an isolated restore target:

```powershell
psql $env:RESTORE_ADMIN_DATABASE_URL -v ON_ERROR_STOP=1 -c "CREATE DATABASE ccm_sync_dev_restore_drill;"
```

## Verification Checks After Restore

Record the source values before backup, then run the same checks against the restored database:

```sql
SELECT count(*) FROM cdl_cases;
SELECT count(*) FROM lab_work_logs;
SELECT count(*) FROM caseproof_accounts;
SELECT count(*) FROM caseproof_account_memberships;
SELECT count(*) FROM caseproof_lab_directory_entries;
SELECT count(*) FROM caseproof_external_exchange_drafts;
SELECT count(*) FROM caseproof_synthetic_trial_onboarding_progress;
SELECT count(*) FROM caseproof_synthetic_trial_review_progress;
SELECT count(*) FROM audit_events;
SELECT COALESCE(
  string_agg(action || ':' || action_count, ',' ORDER BY action),
  'none:0'
)
FROM (
  SELECT action, count(*)::text AS action_count
  FROM audit_events
  GROUP BY action
) AS audit_action_counts;
SELECT md5(COALESCE(
  string_agg(account_id::text || ':' || user_id || ':' || role || ':' || status, ','
    ORDER BY account_id::text, user_id, role, status),
  ''
)) FROM caseproof_account_memberships;
SELECT md5(COALESCE(
  string_agg(workspace_id::text || ':' || user_id || ':' || revision::text || ':' ||
    review_demo_workflow::text || ':' || inspect_packet_readiness::text || ':' ||
    review_closed_actions::text || ':' || identify_next_safe_action::text, ','
    ORDER BY workspace_id::text, user_id),
  ''
)) FROM caseproof_synthetic_trial_onboarding_progress;
SELECT md5(COALESCE(
  string_agg(workspace_id::text || ':' || account_kind || ':' || synthetic::text || ':' ||
    user_id || ':' || summary_id::text || ':' || schema_version::text || ':' ||
    revision::text || ':' || intake_reviewed::text || ':' || evidence_reviewed::text || ':' ||
    missing_information_reviewed::text || ':' || route_posture_reviewed::text || ':' ||
    human_ownership_reviewed::text, ','
    ORDER BY workspace_id::text, user_id, summary_id::text),
  ''
)) FROM caseproof_synthetic_trial_review_progress;
SELECT md5(COALESCE(
  string_agg(record_id::text || ':' || actor_id || ':' || role || ':' || action || ':' ||
    source_client || ':' || array_to_string(changed_fields, '|'), ','
    ORDER BY record_id::text, timestamp, id::text),
  ''
)) FROM audit_events;
SELECT stable_id, status, updated_at
FROM cdl_cases
ORDER BY updated_at DESC
LIMIT 5;
```

Verification must confirm:

- Restored case count matches the source count recorded before backup.
- Restored lab work log count matches the source count recorded before backup, even when the schema-only table has zero rows.
- Restored CaseProof account count matches the source count recorded before backup, including zero-row Phase 1 rehearsals.
- Restored CaseProof account membership count matches the source count recorded before backup, including zero-row Phase 1 rehearsals.
- Restored CaseProof lab directory count matches the source count recorded before backup, including zero-row Phase 2 rehearsals.
- Restored CaseProof external exchange draft count matches the source count recorded before backup, including zero-row schema-only rehearsals.
- Restored CaseProof synthetic trial onboarding progress count matches the source count recorded before backup.
- Restored CaseProof synthetic trial review progress count matches the source count recorded before backup, including zero-row migration-024 rehearsals.
- Restored `audit_events` count matches the source count recorded before backup. Empty, nonnumeric, or mismatched audit count evidence fails the drill.
- The source/restored stable metadata-only audit action summary matches exactly. It contains only aggregate `action:count` values (or `none:0`), never audit payloads, actor IDs, record IDs, patient identifiers, URLs, or secrets.
- Privacy-safe comparison fingerprints for membership/account, onboarding/workspace, review-progress scope, and audit/record associations match exactly. The review-progress fingerprint may include workspace/account/synthetic/user/summary scope, schema version, revision, and the five fixed booleans only; it excludes timestamps and raw PHI/free text. The fingerprints are integrity comparisons, not security hashes, and raw association values are never printed in the result.
- A known synthetic case ID exists after restore.
- Audit rows restore successfully without exporting or displaying raw audit rows.
- Soft-deleted rows remain soft-deleted through `deleted_at`, not hard deleted.
- The backend can start against the restored database with synthetic-only configuration.
- No PHI, real patient identifiers, screenshots, backups, or dumps are committed.

### Case Sync After Restore

**BE-11 server recovery checks and BE-12 restore operations are implemented.** Keep sync and clinic writes paused through restore verification. PostgreSQL xid positions held by phones can be ahead of a point-in-time restore. A logical restore into another cluster can also leave case rows stamped with future xids.

Before starting any restore, audit the installed build on every connected clinic iPhone and record that each includes IP-02 and IP-09. A missing or unverified upgrade blocks the restore. Repeat the build check before reopening phone sync. Pre-IP-02 phones retry 410 and require the upgrade to send `baseFeedEpoch` after a rebaseline.

1. Pause phone sync and block access to all clinic write paths. Drain in-flight writes and stop background writers before restoring. Set `WRITES_PAUSED=true`, restart the backend instances, and verify the marker on each instance as described in the [support runbook](support-diagnosis-runbook.md#pause-and-resume-writes). Keep the restored backend paused when taking it online for verification.
2. Restore the target database and apply the target release migrations, including 044 for feed epochs, 048 for case UPDATE stamping, 049 for clinic settings, 050 for device-record audit actions, 051 for the authoritative doctor-contact feed, and 052 for clinic staff links and their audit actions. Keep write access closed and limit backend access to restoration verification. Record the restored database's epoch and generation from the admin feed-status route before running the command.
3. From the built `sync-backend`, supply the restored target's `DATABASE_URL` with an explicit host and database name through the environment using a database role that can update `cdl_cases` and `doctor_contacts` and insert into `sync_feed_epochs`. Run `node dist/admin/rebaselineSyncFeedAfterRestore.js --confirm-writes-paused`. The command requires the flag, takes the case table publisher lock and, on a schema with migration 051, the doctor contact table lock, restamps active and archived cases and every doctor contact, and publishes one new epoch in the same transaction. It prints only fixed labels and counts capped at 1,000,000. Each successful run publishes a new epoch. It waits at most 5 seconds for each table lock. `restore_rebaseline_lock_unavailable` means case or doctor contact writes are still in flight: the pause is not complete, nothing was changed, and the command can be rerun once writers are drained. If the command fails for any other reason (`restore_rebaseline_failed`), keep writes paused and inspect feed status before deciding whether to rerun it.
4. With an admin session, call `GET /v1/sync/cdl-cases/feed-status`. Confirm the epoch and generation changed from the restored baseline, `hasFutureRows` is `false`, `counts.futureRows` is `0`, and the active and tombstone counts agree with the restore evidence, subject to the count cap. The route remains available while phone sync is disabled. At startup, `cdl_sync_feed_future_rows` indicates future rows and `cdl_sync_feed_status_unavailable` indicates a failed status check. The codes carry no row or connection details.
5. On the isolated synthetic backend, enable the sync API for the verifier and confirm each record and tombstone appears exactly once in a paged full pull and a future cursor returns 410 `cursor_reset`. After the paused checks pass, restart only the isolated, restricted synthetic verifier with writes enabled and confirm that a stale-epoch push returns 410 `cursor_reset` before applying items. Keep the clinic backend paused through this check. Reopen writes only after verification succeeds. Keep phone sync paused until the required phone builds and recovery rehearsal have been verified. Phones must complete a safe full pull before incremental sync or queued changes resume. Lower restored versions and phone-held cases require reconciliation under the [cursor recovery contract](data-contract-v1.md#cursor-recovery-and-restore).

In the synthetic rehearsal, send one push without `baseFeedEpoch` after the rebaseline and verify that it returns 410 before applying items and increments `cdl_sync_epochless_push_rejections_total` once. At reopening, use the admin-only `GET /v1/sync/cdl-cases/metrics` endpoint to record the counter on every backend instance. The count is in memory per backend process on each instance and resets on process restart or deploy. Re-record it on every instance after any restart or deploy. Investigate any further increase and keep affected phones disconnected until their build is verified and recovery succeeds.

## Migration Rollback Procedure

The migration runner serializes execution with a PostgreSQL advisory lock and records each normalized SHA-256 receipt in the `ccm_schema_migrations` ledger. Row-mutation and truncate triggers provide append-only defense in depth, while the controlled database-role boundary and post-run verification remain required. Matching migrations become no-ops; changed, removed, renamed, malformed, duplicated, empty, or gapped migration sets fail closed. There is not yet a down-migration framework. Treat rollback as snapshot restore unless a later migration change adds a tested down migration.

### Recover a failed migration 040 index build

Migration 040 builds `public.cdl_cases_sync_feed_idx` concurrently. A canceled or failed build can leave an invalid index without a 040 receipt. The next migration run can then fail because the index name already exists.

1. Stop migration retries and confirm the database and release against the drill record. Use the approved read-only verifier to confirm 039 is matched and 040 is pending. Inspect the index with the following query.

   ```sql
   SELECT i.indisvalid, i.indisready
   FROM pg_catalog.pg_index AS i
   WHERE i.indexrelid = to_regclass('public.cdl_cases_sync_feed_idx')
     AND i.indrelid = 'public.cdl_cases'::regclass;
   ```

2. If 040 is pending, the index is invalid, and the failed build has ended, use the approved migration role to run `DROP INDEX CONCURRENTLY public.cdl_cases_sync_feed_idx;` as a standalone statement outside a transaction. If the query returns no row, there is no invalid index to drop. If the index is valid with 040 pending, or the ledger and catalog otherwise disagree, stop and reconcile before changing either. Leave receipts intact.
3. Correct the cause of the failed build, rerun `npm run migrate` from the approved release, and run `npm run migrate:verify`. Confirm the expected receipts match with zero pending and the index reports `indisvalid=true` and `indisready=true`. Record the scenario label and counts in the drill evidence.

### Recover a failed migration 045, 046, or 047 index build

Migrations 045, 046, and 047 build these indexes concurrently.

| Migration | Index | Expected keys and predicate |
| --- | --- | --- |
| 045 | `public.audit_events_action_timestamp_id_idx` | `audit_events (action, timestamp DESC, id DESC)` |
| 046 | `public.cdl_cases_archived_page_idx` | `cdl_cases (deleted_at DESC, stable_id DESC) WHERE deleted_at IS NOT NULL` |
| 047 | `public.cdl_cases_active_page_idx` | `cdl_cases ((COALESCE(sync_xid, '0'::xid8)) DESC, stable_id DESC) WHERE deleted_at IS NULL` |

A canceled build can leave an invalid index. The runner verifies the index definition and validity before recording the receipt, including when `IF NOT EXISTS` skips the build.

1. Stop migration retries, confirm the database and release, and verify that the preceding receipts match and the failed migration is pending. Use the approved read-only connection to inspect its index. The query shows 045. For 046 or 047, use the index from the table and `public.cdl_cases`.

   ```sql
   SELECT i.indisvalid, i.indisready, pg_catalog.pg_get_indexdef(i.indexrelid)
   FROM pg_catalog.pg_index AS i
   WHERE i.indexrelid = to_regclass('public.audit_events_action_timestamp_id_idx')
     AND i.indrelid = 'public.audit_events'::regclass;
   ```

2. After the failed build has ended, drop the invalid index with the approved migration role. Run `DROP INDEX CONCURRENTLY public.audit_events_action_timestamp_id_idx;` as a standalone statement outside a transaction, substituting the name for 046 or 047 as needed. If there is no row, proceed without dropping an index. If the ledger has a receipt for an invalid or missing index, or the catalog shows an unexpected definition, stop and reconcile. Preserve the ledger receipts.
3. Correct the cause of the failed build, rerun `npm run migrate`, and run `npm run migrate:verify`. Confirm zero pending receipts and the expected valid, ready index, then record the result in the drill evidence.

### Recover a failed migration 048 trigger install

Migration 048 installs `cdl_cases_stamp_sync_xid` on `public.cdl_cases` in the same transaction as its receipt. If installation fails, confirm 047 matches and 048 is pending. Resolve the cause, such as a write transaction holding the table lock, then rerun `npm run migrate` and `npm run migrate:verify` from the approved release. Verify the receipt and the enabled BEFORE UPDATE trigger in `pg_catalog.pg_trigger`. If the receipt and trigger disagree, stop and reconcile the discrepancy while preserving the ledger.

Before any production migration:

1. Confirm Web Sync CI is green.
2. Run `npm run preflight:production` against the intended production env file.
3. Confirm a fresh provider snapshot exists.
4. Confirm the previous deploy image/commit can be redeployed.
5. Run migrations first against an isolated restored database.
6. Verify `/health`, `/v1/me`, case list, case detail, conflict `409`, and audit lookup with synthetic data.
7. Get owner signoff for the migration window.

If migration validation fails:

1. Stop the deployment.
2. Keep the iPhone workflow local-first and disconnected.
3. Restore the last known-good snapshot into an isolated database.
4. Point staging/backend rollback candidate at the restored database.
5. Verify case count, known case, audit rows, and health checks.
6. Redeploy the previous backend/web commit if needed.
7. Do not retry migration until the failure is fixed and reviewed.

### Read-Only Migration Ledger Check

Get Tina's explicit `[TINA YES: prod DB read]` approval before pointing the verifier at a practice or production ledger. From the release checkout, set `DATABASE_URL` in the command environment to a PostgreSQL URL with an explicit host and database name in the URL itself. Supply a nonstandard port in the URL and omit startup `options`. The verifier reads this variable from the environment and skips the project `.env`. Use a dedicated read-only role with `default_transaction_read_only=on`, SELECT-only grants on `public.ccm_schema_migrations`, and the schema usage and catalog visibility needed for that read. Keep the credential out of shell history and drill evidence.

```sh
cd sync-backend
npm run migrate:verify
```

The verifier opens a `BEGIN READ ONLY` transaction and inspects the ledger schema and receipts. It skips bootstrap, migration SQL and receipt inserts. Record the counts, target fingerprint and any mismatch label. Compare `target=sha256:…` with the approved endpoint's fingerprint before accepting the result. It hashes the UTF-8 JSON array of the URI-decoded, lowercase URL hostname, port as a string (default `"5432"`), and URI-decoded database path without the leading slash. The fingerprint excludes user, password and query parameters. For a 001–042 ledger checked with the 001–043 release, expect `matched=42 pending=1`. Each pending migration is a release version without a ledger receipt. On a receipt mismatch, the matched count is the verified contiguous prefix. If the ledger cannot be read or parsed, zero counts accompany the failure label and provide no evidence of an empty ledger.

A mismatch exits nonzero and reports one label. For example, a 001–042 file set checking a ledger with a 043 receipt reports `missing_from_release`. Stop before running migrations and reconcile the exact release and ledger. The check verifies receipts. It does not prove the live schema or the rollback API is compatible, and a pending count alone does not authorize a migration.

## Failed Deploy Rollback

If a backend or web deploy fails:

1. Do not enter real clinic data through the web app.
2. Revert to the previous known-good deploy in the hosting provider.
3. Confirm the database was not migrated. If it was migrated, follow the migration rollback procedure.
4. Run synthetic smoke: `/health`, web load, login, case list, case detail, conflict `409`, audit lookup.
5. Review logs for tokens, database URLs, and PHI before declaring recovery complete.

## Bad Web Edit Rollback

The backend soft-deletes and audits changed field names, but it does not yet provide a point-and-click undo feature.

For a bad web edit:

1. Identify the affected case ID from the audit event.
2. Stop additional web edits if the issue may affect more records.
3. Use audit metadata and backup/snapshot evidence to determine the prior value.
4. Correct the case through an authorized operator/admin flow, or restore an isolated snapshot and copy back the corrected synthetic/approved value.
5. Record actor, time, affected fields, and correction notes outside the app according to the clinic audit process.

For PHI production, this rollback path requires owner approval before web editing is enabled.

## Conflict Storm Rollback

A conflict storm means many clients or staff actions are receiving stale-write `409 sync_conflict` responses.

1. Pause web editing by limiting access to viewer role or disabling operator/admin access.
2. Keep iPhone sync disabled unless a separate iOS sync PR has been built and tested.
3. Preserve the database and logs for investigation.
4. Export affected conflict/audit metadata without raw PHI values.
5. Restore a snapshot into an isolated database if data integrity is uncertain.
6. Resume writes only after conflict cause, affected records, and manual resolution workflow are documented.

## Backend Outage Rollback

The iPhone app must remain operational offline and local-first.

If the backend is unavailable:

1. Keep the clinic operating from the iPhone local data.
2. Disable or hide web editing for staff until backend health is restored.
3. Verify database health and provider status.
4. Redeploy the last known-good backend image/commit if the outage is deploy-related.
5. If database corruption is suspected, restore the latest backup into an isolated database and verify before switching traffic.

## Production PHI Drill Requirements Before Go-Live

Before any PHI pilot, complete a production-like drill with synthetic data in production-equivalent infrastructure:

- BAA/HIPAA-capable posture confirmed for hosting, database, logs, backups, and auth.
- Provider backup/snapshot enabled and tested.
- Restore into isolated database completed.
- Migration rollback rehearsal completed.
- PHI production preflight prints `PASS`.
- Web CSP/header smoke passes on the final production origins.
- Backend and web smoke tests pass with synthetic data only.
- Log review confirms no request bodies, tokens, database URLs, OCR, notes, attachments, or patient identifiers are logged.
- Owner signs off on RPO, RTO, and go/no-go.

## RPO/RTO Fields

Fill these before go-live:

- Target RPO:
- Actual backup frequency:
- Last backup timestamp:
- Target RTO:
- Actual restore drill duration:
- Restore operator:
- Verification operator:
- Backup provider/tool:
- Restore target database:
- Snapshot or backup ID:
- Related deploy commit:

## CaseProof Migration 031 Metadata

The restore and rollback record must include the synthetic-only migrations `031_caseproof_synthetic_trial_follow_up_retests.sql` and `032_caseproof_synthetic_trial_observation_context.sql`, table `caseproof_synthetic_trial_follow_up_retests`, observation/retest row counts, and schema/association fingerprints that bind the fixed context without exposing it as raw evidence. The record may include only metadata needed to prove the tables are present or absent as expected; it must not include retest payloads, participant identity, claim codes, free text, patient identifiers, PHI, or request bodies. This metadata requirement does not approve a production migration or deployment.

## Owner Signoff

- Owner name:
- Date:
- Environment:
- Confirmed synthetic-only drill completed:
- Confirmed PHI production drill completed before PHI use:
- Confirmed BAA/HIPAA vendor posture:
- Confirmed fresh iPhone `.ccmbackup` required before future iPhone sync:
- Confirmed iPhone sync remains disabled:
- Approved RPO:
- Approved RTO:
- Go/no-go decision:
- Notes:
