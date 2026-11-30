# Release compatibility and rollback record

Signing this record captures the compatibility evidence and identifies the approved rollback target for later use. Tina separately authorizes production promotion and production rollback before either action can proceed.

## Versions to record

- Candidate: the commit being promoted.
- Candidate SHA: ____________________
- Passing Web Sync CI run for that SHA: ____________________
- First-promotion rollback pair: API `7ce4d0bd` with web `63862417`. The annotated tag `ccm-rollback-target-7ce4d0bd` identifies the API commit. Web `63862417` is replaced at promotion and is protected for the rollback window.
- Tag the practice-copy candidate `ccm-candidate-YYYYMMDD-<sha8>` and the promoted release `ccm-release-YYYYMMDD-<sha8>`. Attach tags to the corresponding deploys and keep them fixed. After the first promotion, the promoted tag becomes the rollback target.

## What CI checks for the candidate

Use a passing [Web Sync CI run](../../.github/workflows/web-sync-ci.yml) for the exact candidate SHA to fill in the record. Both jobs use synthetic data.

| Job and phase | What a passing check demonstrates |
| --- | --- |
| `clinic-version-matrix`, release baseline | On an empty PostgreSQL 16 database, the archived API applies migrations 001–042. It creates and reads a synthetic case. A simulated iPhone pulls it using the release's v1 format and pushes a case edit that the API saves with an incremented version. |
| `clinic-version-matrix`, upgrade | The candidate adds its migrations on the same database and preserves the original 42 ledger receipts. The candidate edits the existing case, serves that edit when given the old v1 checkpoint, and advances the checkpoint to v3. Archiving produces a deletion marker in the feed, and unarchiving puts the case back in the feed. The candidate also accepts an older-iPhone v1 push without a feed epoch and delivers the saved edit to a v3 pull. |
| `clinic-version-matrix`, missing-from-release refusal | The archived migration command exits with the expected error for the first newer receipt, migration 043. The upgraded receipts remain unchanged. |
| `clinic-version-matrix`, application rollback | With startup migrations and phone sync disabled, the archived API starts on the upgraded database. Both the candidate before cutover and the archived API return 404 for the phone write routes listed in the rollback procedure, including a valid archive. The release creates a synthetic session with both import gates enabled. Both builds read that pending session with the gates enabled. With backup import enabled and session import disabled on each API, a direct backup dry run succeeds and all five session routes return 404, including GET and cancel for that same session. On roll-forward the session is still pending. The case remains active at the same version. The API can still read the case and its unarchive audit and save a web edit. The database trigger advances the edit's sync position and the ledger stays intact. A separate synthetic compatibility probe exercises IP-02 v3 cursor rejection and fresh v1 pull, and the marked patient push rejection. |
| `clinic-version-matrix`, roll-forward | The candidate migration command runs again without changing receipts. A simulated phone that kept its earlier v3 checkpoint then receives the edit made during rollback and advances its checkpoint. |
| `clinic-version-matrix`, runtime log scan | For the exercised API requests in all four phases, the script checks matching method, route and status entries and scans the captured logs for credentials, connection strings and synthetic sensitive markers. It also scans the migration command output, including the expected refusal. |
| `clinic-legacy-web-compat` | In Chrome, the archived web build `63862417` signs in by token against the candidate API, loads cases and doctor contacts, opens a case, saves an edit with a higher displayed version and creates a case that appears in the list. A stale save receives 409 and shows a conflict. The disabled AI photo-extract probe returns the expected 404 response. Pending desk requests drain and the smoke fails on unexpected API, page or console errors. |

The [version matrix](../../scripts/web-sync-ci-version-matrix.cjs) exercises the phone's requests over HTTP. Verify installed builds on the clinic devices separately. The [legacy web smoke](../../web/scripts/legacy-web-compat-smoke.mjs) covers the archived web build's rollback-window compatibility with the candidate API.

**Open item for later promotions.** Both CI jobs pin the first rollback pair today. Once a promoted tag becomes the target, re-run the compatibility rehearsal with that pair and record its evidence before relying on it for a subsequent promotion.

## iPhones

The minimum supported build contains IP-02 cursor recovery and the admin-only delete changes: a build from `656e4d9a` or later (IP-02 is `656e4d9a`; the admin-only delete changes landed earlier, by `1d716a44`). A snapshot restore also needs IP-09 restore reconciliation: a build from `3de2c3e2` or later. Update every clinic phone below the minimum before any promotion, and below the restore minimum before any snapshot restore. Disconnecting and reconnecting does not count as recovery. Tina supplies the installed versions. Use a non-identifying device label.

| Clinic phone | App version | Build number | Build SHA | `656e4d9a` or later | `3de2c3e2` or later |
| --- | --- | --- | --- | --- | --- |
| ____________________ | __________ | __________ | __________ | __________ | __________ |
| ____________________ | __________ | __________ | __________ | __________ | __________ |

## Database compatibility

Migrations are expand-only. Application rollback leaves the upgraded schema, migration ledger and stored clinic data in place. API `7ce4d0bd` accepts that newer database when started with `RUN_MIGRATIONS_ON_START=false`, as shown in the matrix rollback phase. Keep this setting off and do not run the archived migration command. The [migration guard](../../sync-backend/src/db/migrate.ts#L292-L325) rejects a receipt missing from the release during strict verification. The [readiness scanner](../../sync-backend/src/db/readiness.ts#L27-L40) in the candidate can recognize a valid newer ledger as `schema_ahead` while still rejecting invalid receipts. The old API's ability to start, read and write is checked directly by the matrix.

The [release ledger manifest](../../sync-backend/tests/fixtures/migration-ledger-manifest.json) contains 53 migrations.

Before the first promotion, confirm migration 048 is applied and its BE-13 update trigger is enabled.

**Health check.** API `7ce4d0bd` has no `/ready` route. While it is the rollback target, production must keep `healthCheckPath: /health`. Move the health check to `/ready` (D11) only once the rollback target itself serves `/ready`, or switch it back to `/health` before redeploying `7ce4d0bd`; otherwise the platform marks the rollback deploy unhealthy and never routes traffic to it. The rollback rehearsal verifies that the trigger stamps case edits saved by the old API.

### Migrations newer than the first rollback target

- `043_cdl_case_soft_restore_audit_action.sql`
- `044_sync_feed_epoch.sql`
- `045_audit_events_action_timestamp_index.sql`
- `046_cdl_cases_archived_page_index.sql`
- `047_cdl_cases_active_page_index.sql`
- `048_cdl_case_sync_xid_update_trigger.sql`
- `049_clinic_settings.sql`
- `050_device_record_push_audit_actions.sql`
- `051_doctor_contact_authority.sql`
- `052_clinic_staff_links.sql`
- `053_iphone_archive_admissions.sql`

Migration 053 adds rolling iPhone archive admission accounting and expands the audit action check. Earlier binaries retain their existing audit actions. Follow the [bulk archive restore procedure](incident-bulk-archive-restore.md) for an affected clinic.

## Application rollback

1. If a deploy fails, keep real clinic data out of the web app while recovery is being verified. Confirm Tina's separate production rollback decision and the API and web versions approved for this rollback.
2. Before redeploying, check the database. With Tina's separate `[TINA YES: prod DB read]`, run the [read-only migration ledger check](database-backup-restore-drill.md#read-only-migration-ledger-check) and confirm the receipts match the candidate with nothing pending, and that migration 048's trigger is enabled. If a migration failed, the ledger does not match, or an index build left an invalid index, stop and follow [Failed Migration Recovery](database-backup-restore-drill.md#failed-migration-recovery) before any redeploy.
3. **Pause phone writes on the serving API before switching traffic.** The D1 rollback target `7ce4d0bd` is acceptable only with phone pushes paused. Migration 053 alone cannot enforce the breaker. Apply every setting below on the serving API and carry the same values into the D1 deploy. The current API also has the global `WRITES_PAUSED` switch. D1 predates it and requires the individual gates. These flags also disable associated pulls and web actions.

   | Set on both builds | Routes covered |
   |---|---|
   | `IPHONE_BIDIRECTIONAL_SYNC_ENABLED=false` | `POST /v1/sync/cdl-cases/push` (archives and upserts), `POST /v1/sync/cdl-cases/pull` (pull audit), `PUT /v1/sync/iphone-dashboard` |
   | `PATIENT_SYNC_ENABLED=false` | `POST /v1/sync/patients/push` |
   | `TASK_ITEM_SYNC_ENABLED=false` | `POST /v1/sync/task-items/push` |
   | `OPERATIONAL_ASSET_SYNC_ENABLED=false` | `POST /v1/sync/operational-assets/push` |
   | `DOCTOR_CONTACT_SYNC_ENABLED=false` | `POST /v1/sync/doctor-contacts/push`, including older phones that upload contacts. Current phones pull authoritative contacts. |
   | `PENDING_REVIEW_SYNC_ENABLED=false` | `POST /v1/sync/pending-reviews/push`, `POST /v1/sync/pending-reviews/resolution-requests/acknowledge` and the related web resolution-request POST |
   | `IPHONE_BACKUP_IMPORT_ENABLED=false` | Direct iPhone backup dry-run and commit under `/v1/imports/iphone-backup`, plus all backup session operations |
   | `IPHONE_IMPORT_SESSION_ENABLED=false` | Session creation and cancellation, and the phone's `dry-run-upload` and `commit-upload` POSTs under `/v1/imports/iphone-backup/sessions/:id`, including already-issued session codes |
   | `IMPROVEMENT_SYSTEM_ENABLED=false` | Phone telemetry via `POST /v1/improvement/events/batch` |

   Before switching traffic, probe each route in the table on the serving API and confirm HTTP 404 `not_found`. Use admin authentication for staff routes and a synthetic session ID for uploads.

   The shipped phone clients use the push route for CDL cases. The separate legacy `POST /v1/sync/cdl-cases/batch` and staff case CRUD have no phone feature gate on D1. If a custom client sends phone writes there, block its access before cutover. Both builds always refuse the reserved lab-work-log phone push and session routes.

4. Confirm the production health check is `/health` (see Health check above). Redeploy that API and web pair against the existing database with startup migrations disabled. Confirm the application versions and preserve the database and its migration receipts.
5. Repeat the synthetic probes against the running D1 API and verify the routes in the table each return HTTP 404 `not_found`. Run the synthetic smoke for API health, web load, login, case list and detail, a stale edit returning 409, and audit lookup. Review logs for exposed tokens, database URLs or patient information before declaring recovery complete.
6. Tell every clinic phone operator to stop sync and retain queued changes. Keep phone pushes paused throughout the D1 rollback. After roll-forward, verify the breaker on the running build and review queued archives and delete markers before restoring the prior flag settings. IP-02 can recover from an invalid checkpoint with a fresh pull. The BE-13 database trigger in [migration 048](../../sync-backend/src/db/migrations/048_cdl_case_sync_xid_update_trigger.sql) records a new feed position for case updates written by the old API, so a phone that retained its v3 checkpoint can receive those updates.

A snapshot restore is a separate recovery decision that replaces the database contents from a backup and establishes a new sync baseline for phones. Follow the [database backup and restore drill](database-backup-restore-drill.md#case-sync-after-restore) for the write pause, phone backups, isolated restore, feed rebaseline and verification before reopening writes.

## Owner sign-off

This sign-off records that the evidence above was reviewed. It does not authorize a production promotion or a production rollback; each needs Tina's own separate decision at the time, recorded where production changes are approved.

- Name: ____________________
- Date: ____________________
- Evidence reviewed for candidate SHA: ____________________
- Rollback target confirmed (API and web pair): ____________________
