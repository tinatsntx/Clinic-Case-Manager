# Database Backup, Snapshot Restore, and Failed Migration Recovery Drill

This drill is required before any PHI production pilot for the web sync backend. It is not approval to use the current web sync stack with real clinic data.

A snapshot restore recovers a copy of the database from a backup and requires a new phone sync baseline. For a deploy failure on a healthy, compatible database, follow the [application rollback record](release-compatibility-and-rollback.md#application-rollback) to redeploy the approved API and web pair on the existing database.

Run the drill in this order:

1. Local synthetic database.
2. Synthetic-only staging database.
3. PHI production database rehearsal before go-live, using an isolated restore target and owner signoff.

Run failure scenarios only in synthetic staging or CI (D11). Use disposable local synthetic data for the executable drill. Keep clinic phones disconnected through backup and restore. Use only approved synthetic phones for the device rehearsal against the isolated backend.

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

Use two isolated PostgreSQL 16 clusters. The source database name must include `dev`, `test`, `staging`, `synthetic`, or `drill`. Prepare the source schema and fictional fixtures before pausing writes. Include at least one active case, one archived case, and one authoritative doctor contact. The executable runs the migrations and idempotent synthetic seed on the source for setup, then keeps both API verifiers paused for all reads.

Use an older transaction-ID timeline on the scratch cluster. A PostgreSQL v3 case cursor has no epoch and gets 410 when its xid is at or above the restored cluster's snapshot limit. A same-cluster restore or an in-range pre-backup cursor can return 200 with the new epoch, which a current phone handles by discarding the old cursor. This drill requires the separate ahead-of-timeline 410 scenario. On disposable clusters, use a fresh scratch cluster and a source with sufficient committed transactions before stamping the fictional cases. The drill captures its cursor from the source API before the dump.

From `sync-backend`, run a dry run first:

```powershell
$env:ALLOW_SYNTHETIC_DB_DRILL="true"
$env:NODE_ENV="development"
$env:DATABASE_URL="postgres://localhost:5433/ccm_sync_dev"
$env:RESTORE_DATABASE_URL="postgres://localhost:5434/ccm_sync_restore_drill"
npm run drill:db-restore -- --dry-run
```

The dry run reports safety checks and the command plan. For execution, put the PostgreSQL 16 client tools on PATH, complete the write pause and D8 phone backup steps below, then rerun without `--dry-run`. The executable verifies the existing routes in process without exposing a listening API.

The script creates a new scratch database and drops it after the checks, including on verification failure. If the name already exists, choose a fresh one. If create/drop commands need a maintenance connection, set `RESTORE_ADMIN_DATABASE_URL` to a database on the same host and port as the scratch target. Otherwise the script uses `postgres` on the scratch cluster. Supply credentials through the environment. Connection URLs use explicit fields without query overrides.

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
# Use a separate scratch cluster (D9), not the source cluster. The cursor-reset check needs its own timeline.
$env:RESTORE_DATABASE_URL="postgres://scratch-drill-host.invalid:5432/ccm_sync_dev_restore_drill"
createdb --host scratch-drill-host.invalid ccm_sync_dev_restore_drill
pg_restore --dbname $env:RESTORE_DATABASE_URL --exit-on-error --no-owner --no-privileges ccm-sync-backup.dump
```

If using `psql` instead of `createdb`, connect to a maintenance database and create an isolated restore target:

```powershell
psql $env:RESTORE_ADMIN_DATABASE_URL -v ON_ERROR_STOP=1 -c "CREATE DATABASE ccm_sync_dev_restore_drill;"
```

## Verification Checks After Restore

Record the source values before backup, then run the same checks against the restored database:

```sql
SELECT count(*) FROM cdl_cases;
SELECT count(*) FROM cdl_cases WHERE deleted_at IS NOT NULL;
SELECT count(*) FROM doctor_contacts;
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
- Source and restored SHA-256 case and contact fingerprints match. The drill hashes canonical row JSON in UTC, then hashes the ordered row digests, sorted by stable ID. Case and contact fingerprints omit only `sync_xid`, the feed position a rebaseline restamps. Archive state, clinical dates, version counters, and record timestamps remain part of the comparison.
- Archived case and doctor contact counts match the source. Record aggregate counts and digests only.
- Audit rows restore successfully without exporting or displaying raw audit rows.
- Soft-deleted rows remain soft-deleted through `deleted_at`, not hard deleted.
- The backend can start against the restored database with synthetic-only configuration.
- No PHI, real patient identifiers, screenshots, backups, or dumps are committed.

### Case Sync After Restore

1. **Pause writes.** Pause phone sync and block all clinic write paths. Drain in-flight writes and stop background writers. Set `WRITES_PAUSED=true`, restart the backend instances, and verify the marker on each instance using the [support runbook](support-diagnosis-runbook.md#pause-and-resume-writes).
2. **Verify phone builds and back up every phone (D8).** Verify that every connected phone is running a build with IP-02 and IP-09. Verify the [minimum supported build](release-compatibility-and-rollback.md#iphones) from D2 as well. Export a fresh iPhone `.ccmbackup` on every phone while writes are paused. Verify each export completed and is retrievable in its approved storage location. Record completion and build per device in the restricted drill record. Keep phones disconnected after export. A missing backup or unverified build blocks the restore.
3. **Capture and dump.** Record the source fingerprints and counts. On the paused synthetic verifier, take an actual case feed cursor and terminal doctor-contact checkpoint before running `pg_dump`. Keep the tokens private.
4. **Restore into scratch (D9).** Load the custom dump into a fresh isolated database on a separate scratch cluster. The executable migrates its synthetic source first, so the restored dump already contains the target schema.
5. **Compare the scratch contents.** Right after `pg_restore`, before applying any newer migrations, match the source fingerprints, total and archived case counts, and contact counts. Keep writes paused on any mismatch. For a manual recovery, then apply and verify the target release migrations and recheck the counts before the rebaseline.
6. **Rebaseline.** Record the scratch epoch and generation from the admin feed-status route. From the built `sync-backend`, run `node dist/admin/rebaselineSyncFeedAfterRestore.js --confirm-writes-paused` with the scratch `DATABASE_URL`. The command locks and restamps cases and, on schema 051 or later, doctor contacts. It publishes one epoch in the same transaction. `restore_rebaseline_lock_unavailable` means a table lock could not be acquired within five seconds. Check for in-flight writes and rerun the verification after resolving them.
7. **Check the feeds.** Confirm a changed epoch, one generation advance, zero future case rows (startup logs `cdl_sync_feed_future_rows` if any remain), and the expected active and tombstone counts from `GET /v1/sync/cdl-cases/feed-status`. Page a null-cursor case pull and a full authoritative doctor-contact snapshot starting at `since=0`, which includes deleted contacts. Verify the source identities and counts, with each case and tombstone delivered exactly once. Send the actual pre-backup case cursor and contact checkpoint to their respective routes. The contact checkpoint carries the epoch and must return 410 `cursor_reset`. A case cursor carries no epoch: it returns 410 when its position is ahead of the restored timeline (the executable's separate-cluster drill), and otherwise 200 with the new `feedEpoch`, as on a same-timeline or point-in-time restore. Either passes, because phones with IP-02 rebaseline on the epoch change. Record only counts, hashes and fixed check labels.
8. **Rehearse a rejected push.** On the isolated synthetic verifier only, enable writes for the rejection probe. Send one push without `baseFeedEpoch` and verify 410 `cursor_reset` and an increment of one in `cdl_sync_epochless_push_rejections_total` from admin `GET /v1/sync/cdl-cases/metrics`. Record the counter before and after the probe. Also confirm a stale-epoch push returns 410 `cursor_reset` before applying items. Keep clinic writes paused. The counter is per backend process and resets on restart or deploy.
9. **Reopen only after every check passes.** Reconfirm IP-02 and IP-09 on every connected phone before reopening, and verify each approved synthetic phone completes a safe full pull before incremental sync or queued changes resume. Exercise the lower-version and phone-held case recovery in the [cursor recovery contract](data-contract-v1.md#cursor-recovery-and-restore). For a phone-held case, **Use iPhone Version** sends it for review. **Use Web Version** requires explicit confirmation, removes it from that phone, and preserves local audit history. At reopening, record the rejection counter on every backend instance. Re-record after a restart or deploy, investigate subsequent increases, and keep affected phones disconnected until their builds and recovery are verified.

The executable reports restore `PASS` only after content and feed verification succeeds and the scratch database is removed. After a manual verification, drop the scratch database (`dropdb --host scratch-drill-host.invalid ccm_sync_dev_restore_drill`) as D9 requires. Record physical-phone verification separately before signoff.

## Failed Migration Recovery

The migration runner serializes execution with a PostgreSQL advisory lock and records each normalized SHA-256 receipt in the `ccm_schema_migrations` ledger. Row-mutation and truncate triggers provide append-only defense in depth, while the controlled database-role boundary and post-run verification remain required. Matching migrations become no-ops. Changed, removed, renamed, malformed, duplicated, empty, or gapped migration sets fail closed. For a failed migration, use the applicable recovery steps below. When database contents must be recovered, rehearse restoring the snapshot into an isolated database. Successful expand-only migrations stay applied during an application rollback.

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
3. If database recovery requires a restore, load the last known-good snapshot into an isolated database.
4. For that restore, point the isolated staging backend at the restored database.
5. Verify case count, known case, audit rows, and health checks against the restored copy.
6. If application rollback is also needed, follow the separate [application rollback procedure](release-compatibility-and-rollback.md#application-rollback).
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

Use the [application rollback procedure](release-compatibility-and-rollback.md#application-rollback) for the approved release pair, database checks, synthetic smoke and log review. If recovery also requires a database restore, use the [isolated restore and phone rebaseline sequence](#case-sync-after-restore).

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
- Snapshot restore and failed migration recovery rehearsal completed. Record the application rollback rehearsal separately in the [release compatibility record](release-compatibility-and-rollback.md).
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
