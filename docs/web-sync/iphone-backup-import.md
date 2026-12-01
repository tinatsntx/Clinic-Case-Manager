# iPhone Backup Import For Web Sync

This runbook covers the one-time iPhone backup import bridge for the web sync backend. It is not live iPhone sync, does not enable any iPhone network client, and must stay disabled until the target environment is explicitly approved for the data being imported.

For the difference between one-time import/upload sessions and the disabled-by-default bidirectional sync API foundation, see `docs/web-sync/manual-or-bidirectional-sync.md`.

## Safety Status

- `IPHONE_BACKUP_IMPORT_ENABLED=false` by default.
- Import endpoints are admin-only.
- Import is one-way from an exported iPhone `.ccmbackup` package or backup metadata JSON file into the web backend.
- The iPhone app remains local-first and unchanged by this flow.
- Do not import real clinic data until the PHI production resource gate, owner go/no-go, vendor posture, backup/restore path, log review, and import-specific owner approval are complete.
- Do not upload screenshots, backup packages, raw logs, access tokens, database URLs, or real clinic data to git or issue/PR comments.

## Detected iPhone Backup Format

The current iPhone backup export creates a `.ccmbackup` package. The package contains:

- `metadata.json`: JSON backup metadata and records.
- `images/`: exported image files referenced by metadata.

The current full-backup package schema is version `6`. It adds device-only `settings` and `history` blocks. The phone's web-import export stays at version `5`. The app also supports older backup metadata versions. The web import accepts JSON metadata with schema versions `1` through `6`. It reads only `cdlCases`, and drops the v6 `settings` and `history` blocks (which can hold report recipient emails and audit change details) when it parses the backup, before any use.

For the web import, either choose the `.ccmbackup` package folder directly or choose `metadata.json` from inside the package. Legacy JSON backup files are also accepted. The `.ccmbackup` package is a directory-style package, not a zip archive. If package images are included in the folder upload, the web importer ignores them and reports a count-style warning; it does not import attachments or photos.

## Imported Scope

The first web import imports CDL case records only. Future row-level in-house lab import or sync must follow `docs/in-house-lab-row-sync-contract.md`; the current iPhone upload metadata path remains CDL-only and does not send lab rows.

Imported fields are limited to the web sync case projection, including:

- stable case UUID
- case date
- direction
- status
- provider name
- patient identifier
- case type
- priority
- due/sent/received dates
- lab metadata such as lab name, case ID, product, tooth, and shade
- sync timestamps used for conflict/idempotency checks

The importer does not import or expose these first-pass fields:

- attachments and photos
- image files
- free-text notes
- raw OCR text
- charting note raw text
- doctor reports
- Google Sheets webhook state
- AI proxy state
- iPhone sync state

If skipped data is present, the dry-run returns count-style warnings only. It must not return raw case payloads.

## Backend Configuration

Required backend env when intentionally enabling the import:

```text
IPHONE_BACKUP_IMPORT_ENABLED=true
IPHONE_BACKUP_IMPORT_MAX_BYTES=5242880
IPHONE_IMPORT_SESSION_ENABLED=true
IPHONE_IMPORT_SESSION_TTL_MINUTES=10
IPHONE_IMPORT_SESSION_CODE_BYTES=16
REQUEST_BODY_LIMIT_BYTES=5242880
```

Keep `REQUEST_BODY_LIMIT_BYTES` at least as large as `IPHONE_BACKUP_IMPORT_MAX_BYTES`, because the web app posts either selected JSON metadata or multipart `.ccmbackup` package contents to the backend. Keep both values as small as practical for the approved import window.

`IPHONE_IMPORT_SESSION_ENABLED` controls the one-time iPhone upload session bridge. Keep it `false` unless an admin is actively creating a short-lived import code for a local/synthetic test or an owner-approved PHI production import window.

Production-like PHI import also requires:

```text
AUTH_MODE=oidc
DEV_AUTH_ENABLED=false
SYNTHETIC_OIDC_IDP_ENABLED=false
OIDC_AUTH_DIAGNOSTICS_ENABLED=false
SEED_SYNTHETIC_DATA=false
IPHONE_SYNC_ENABLED=false
```

Disable the import flag again after the approved import window unless there is an active owner-approved reason to keep it enabled.

## Backend Endpoints

```text
POST /v1/imports/iphone-backup/dry-run
POST /v1/imports/iphone-backup/commit
POST /v1/imports/iphone-backup/sessions
GET /v1/imports/iphone-backup/sessions/:id
POST /v1/imports/iphone-backup/sessions/:id/cancel
POST /v1/imports/iphone-backup/sessions/:id/dry-run-upload
POST /v1/imports/iphone-backup/sessions/:id/commit-upload
```

The direct dry-run and commit endpoints require an authenticated `admin` role. Session create/status/cancel endpoints also require `admin`.

The session upload endpoints authenticate with `X-Import-Session-Code`, not a bearer token. The backend stores only a hash of that one-time code. The code expires, can be used once for commit, and is returned only in the create response.

Create response includes the raw code once:

```json
{
  "id": "session-uuid",
  "uploadCode": "ABCD-1234",
  "expiresAt": "2026-05-28T23:10:00.000Z"
}
```

When `IPHONE_BACKUP_IMPORT_ENABLED=false`, the endpoints return `404` so environments that have not approved import do not expose an active import surface. Session endpoints also require `IPHONE_IMPORT_SESSION_ENABLED=true`.

The dry-run response contains counts and warnings. Direct dry-run also returns an opaque `previewToken`. Send it in the `X-Import-Preview-Token` header when committing the same JSON or multipart backup. The token binds the backup case rows and import format to the authenticated admin for 10 minutes. JSON object key order and formatting are ignored. Commit returns HTTP 400 `invalid_import_preview` for missing, changed, expired, or foreign-actor tokens. Run a new preview after that error. The token is signed by the running backend process, so a restart or a different backend instance also requires a new preview. Commit rechecks the cases against current backend data.

```json
{
  "source": "iphone_backup",
  "sourceType": "ccmbackup_package",
  "schemaVersion": 5,
  "recordsFound": 0,
  "newCases": 0,
  "updates": 0,
  "unchanged": 0,
  "conflicts": 0,
  "skipped": 0,
  "warnings": [],
  "committed": false
}
```

The commit response uses the same summary shape with `committed=true`.

## Synthetic Import Smoke Runner

The hosted `.ccmbackup` import pipeline can be proven without relying on browser file-picker automation:

```powershell
cd sync-backend
npm run smoke:iphone-import -- --env-file ..\.env.iphone-import-smoke.local --fixture-dir ..\SyntheticSmoke.ccmbackup
```

Use an untracked env file only:

```text
IMPORT_SMOKE_BACKEND_URL=https://api.cliniccasemanager.app
IMPORT_SMOKE_API_TOKEN=<temporary admin token only>
IMPORT_SMOKE_EXPECT_SYNTHETIC_ONLY=true
IMPORT_SMOKE_EXPECTED_RECORDS=2
IMPORT_SMOKE_EXPECTED_FINAL_ACTIVE_COUNT=0
```

To exercise a one-time upload session, create a session in the admin UI or API, then add:

```text
IMPORT_SMOKE_SESSION_ID=<session UUID>
IMPORT_SMOKE_SESSION_CODE=<one-time code shown once>
```

In session mode, the runner uploads with `X-Import-Session-Code`. `IMPORT_SMOKE_API_TOKEN` is still used only for post-commit case-list verification, audit lookup, and cleanup.

The fixture directory must be a synthetic `.ccmbackup` package folder with root `metadata.json`. The runner uploads the package as multipart form data while preserving package-relative filenames, including ignored files under `images/`.

The runner checks backend health, dry-run counts, commit counts, case-list visibility, idempotent re-import, metadata-only audit events, admin archive cleanup, and final active case count. It prints safe hostnames, count-style facts, and PASS/FAIL status only. It must not print the temporary token, authorization header, raw backup JSON, raw case payloads, database URLs, screenshots, or real patient identifiers.

Use `--dry-run-only` to prove parsing/counts without writing records. Use `--skip-cleanup` only when intentionally leaving synthetic cases for a separate manual cleanup step.

## Import Behavior

- New iPhone cases are inserted into the web backend.
- Re-importing the same backup is idempotent and should report unchanged records rather than creating duplicates.
- Imported records update existing backend records only when the iPhone record is newer than the backend record.
- If the backend record is newer, deleted, or differs at the same timestamp, the import reports a conflict and does not overwrite it.
- For an existing case, omitting `digitalCase`, `deliveryMode`, `shipDate`, `estimatedArrivalAtCdl`, or `nextWalkoverDate` preserves the backend value. An explicit JSON `null` or empty string still clears the field on an accepted update. For new cases, omitted fields start as `null`.
- Commit creates metadata-only audit events with action `iphone_backup_import`.
- Audit events store actor ID, role, action, record ID, source client, timestamp, and changed field names only.
- The importer does not hard-delete records.
- Multipart package uploads extract only the first root-level `metadata.json` path from the `.ccmbackup` package and reject missing, ambiguous, or unsafe archive paths.
- Binary zip/archive uploads are not parsed; use the directory-style `.ccmbackup` package folder or its `metadata.json` file.

## Hosted Non-PHI Rehearsal Evidence

2026-05-28 hosted API smoke used the non-PHI prod-rehearsal backend from main `8cc58b83699cde7128909dfffa14b577159fb014`. Backend deploy `dep-d8cbh6v7f7vs73d2qkpg`, web deploy `dep-d8cbh76l51nc739o2b70`, and migration job `job-d8cbhqek1jcs738ppbv0` completed from that main SHA before the import smoke.

For the import window only, the non-PHI prod-rehearsal backend was temporarily switched to token auth with an admin service actor, `IPHONE_BACKUP_IMPORT_ENABLED=true`, and 5 MB request/import limits. A fresh temporary token was stored only in Render/local process memory and was not printed or committed. After the smoke, the backend was restored to OIDC mode with `IPHONE_BACKUP_IMPORT_ENABLED=false`; restore deploy `dep-d8cbqbkua31s73at1of0` went live, `SYNC_API_TOKEN` was removed from Render env, and an invalid token returned HTTP `401`.

The hosted smoke used an in-memory synthetic `metadata.json` fixture with two synthetic CDL case records. Results:

- `/v1/me` verified token-mode `admin` access for the temporary smoke actor.
- Active cases before import: `0`.
- Dry-run returned `recordsFound=2`, `newCases=2`, `updates=0`, `unchanged=0`, `conflicts=0`, `skipped=0`, `committed=false`, and left active cases at `0`.
- Commit returned `recordsFound=2`, `newCases=2`, `committed=true`, created two active imported synthetic cases, and produced one metadata-only `iphone_backup_import` audit event per imported case.
- Re-running dry-run and commit reported `newCases=0` and `unchanged=2`, proving idempotency/no duplicates.
- Admin cleanup soft-deleted both imported synthetic cases through the normal archive path; both ended at `syncVersion=2`, and active cases returned to `0`.
- Backend log review scanned 100 recent prod-rehearsal log entries with zero hits for bearer/auth header terms, access/id/refresh token names, JWT-looking values, database URLs, synthetic import identifiers, patient identifier field names, or raw case payload field names.

This proves the hosted backend import API path for non-PHI synthetic data only. It does not approve real clinic backup import, does not prove browser file-picker upload in Chrome, does not enable live iPhone sync, and does not replace the separate clean PHI production resource gate and owner-approved import window.

2026-05-28 repeatable runner validation added `npm run smoke:iphone-import` and reran the hosted non-PHI import proof from main `bf92b653b17215e3f918e188aa36dffb97a58da6`. The backend was temporarily switched to token-mode admin import for deploy `dep-d8cdc16gvqtc7383vgo0`, then restored to OIDC/import-disabled state in deploy `dep-d8cdeh68bjmc73c24rr0`. The runner passed against a fresh synthetic two-record `.ccmbackup` fixture: health, dry-run, commit, case-list verification, idempotent re-import, metadata-only audit lookup, admin soft-delete cleanup, and final active case count `0`. The first runner attempt exposed that empty `DELETE` requests must not send `Content-Type: application/json`; the runner now sends JSON content type only when a JSON body is present. Temporary token and fixture files were deleted, `SYNC_API_TOKEN` was removed from Render, and a 100-entry backend log review found zero hits for token/auth header terms, access/id/refresh token names, JWT-looking values, database URLs, synthetic import identifiers, patient identifier field names, or raw case payload field names.

2026-05-28 one-time import session validation reran the hosted non-PHI import proof from main `8c376074ffe5c5e3c7d5494ae39674ea5598172b` after PR #70 added the disabled-by-default session bridge. Backend deploy `dep-d8ce9qurnols739isi70`, web deploy `dep-d8ce9tpnrd2s73djaqug`, migration deploy `dep-d8ceambbc2fs7382to1g`, temporary session-enabled import deploy `dep-d8ced9e8bjmc73c2pil0`, and final restore deploy `dep-d8ceg7m8bjmc73c2rong` completed from that main SHA. The successful smoke used a local synthetic two-record `.ccmbackup` package folder and a one-time upload session code shown once by the admin session API; the raw code, temporary token, env file, and fixture folder stayed local and were deleted after the run.

Session-mode runner results:

- Backend health passed before upload.
- The upload used `X-Import-Session-Code`; no bearer token was sent to the dry-run or commit upload endpoints.
- Dry-run returned `recordsFound=2`, `newCases=2`, `updates=0`, and `unchanged=0`.
- Commit returned `recordsFound=2`, `newCases=2`, `updates=0`, and `unchanged=0`.
- Case-list verification found the two imported synthetic active records.
- Reusing the same session upload code was rejected with HTTP `409`.
- Audit metadata lookup found import audit coverage for both synthetic cases.
- Admin cleanup soft-deleted both imported cases through the normal archive path, and final active case count returned to `0`.
- Fixture-authoring lessons from failed preflight attempts: use the iPhone backup field name `date`, keep patient identifiers in the `LAST, I####` format, and avoid reusing archived synthetic identifiers when the proof expects new active cases.
- After the smoke, Render was restored to `AUTH_MODE=oidc`, `IPHONE_BACKUP_IMPORT_ENABLED=false`, `IPHONE_IMPORT_SESSION_ENABLED=false`, `OIDC_AUTH_DIAGNOSTICS_ENABLED=false`, `RUN_MIGRATIONS_ON_START=false`, `SEED_SYNTHETIC_DATA=false`, `SYNTHETIC_OIDC_IDP_ENABLED=false`, and no `SYNC_API_TOKEN`; backend health and web root returned HTTP `200`.
- Backend log review scanned 100 recent prod-rehearsal log entries with zero hits for bearer/auth header terms, access/id/refresh token names, JWT-looking values, database URL terms, synthetic smoke identifiers, session code/header terms, patient identifier field names, or raw case payload field names.

This proves the hosted backend one-time import session path for non-PHI synthetic data only. It does not approve real clinic backup import, does not enable live iPhone sync, and does not replace the separate clean PHI production resource gate, owner go/no-go, and owner-approved import window.

Local automated coverage now also proves direct `.ccmbackup` package-folder multipart upload with synthetic files: the backend extracts root `metadata.json`, ignores `images/`, rejects missing/ambiguous metadata and path traversal, preserves idempotency, and keeps legacy JSON metadata import working.

## Web Flow

Admins see `Import Backup` in the web app navigation.

The page flow is:

1. Choose an iPhone `.ccmbackup` package folder, choose `metadata.json` from inside the package, or choose a legacy JSON backup file.
2. Run `Preview import`.
3. Review the count-only summary and warnings.
4. Run `Import cases` only after the dry-run summary is acceptable.

The UI must not display raw patient names, raw notes, OCR text, attachments, photos, tokens, or raw JSON payloads.

Admins also see `iPhone Upload Session` on the import page. They can create a short-lived one-time code, see the code once, click `Copy iPhone Setup` to copy the approved backend API URL, session ID, one-time upload code, and expiration timestamp for local phone entry, refresh session status, cancel an unused session, and review dry-run/commit summaries after a session upload.

The iPhone app also includes a manual `Upload Backup to Web` screen under Settings -> Data backup. It can paste the web-generated setup text with `Paste Session Details`, creates a fresh temporary metadata-only CDL case export, uploads only that `metadata.json` file through the one-time session dry-run/commit endpoints, shows count-only preview/commit summaries, clears the one-time code after a successful commit, and deletes the temporary export directory after each upload attempt. It does not stage photo attachments, notes, raw OCR/charting text, patients, tasks, appointments, lab logs, doctor contacts, report logs, or operational assets for this web import upload. This is not background sync and does not change local iPhone data. The phone-side upload client accepts only the approved production API host `https://api.cliniccasemanager.app` and rejects HTTP, private/local/reserved hosts, redirects, and unapproved backend hostnames.

For the owner-run, non-PHI physical iPhone validation procedure, use `docs/web-sync/iphone-device-upload-smoke.md`.

## Approved Import Checklist

Before any real clinic backup import:

- PHI production resources are separate and clean.
- `docs/web-sync/phi-pilot-go-no-go.md` is signed.
- `npm run preflight:production` passes for the target.
- `npm run preflight:phi-production` passes for the target.
- Backup/restore evidence exists for the target database.
- Log review owner and rollback owner are assigned.
- Import owner approves the backup file and import window.
- A fresh iPhone `.ccmbackup` exists.
- The original iPhone backup remains preserved outside git.
- `IPHONE_BACKUP_IMPORT_ENABLED=true` only for the approved import window.
- `IPHONE_IMPORT_SESSION_ENABLED=true` only if using a one-time upload code during the approved import window.
- `IPHONE_SYNC_ENABLED=false`.
- Dry-run completes and the count-only summary is accepted.
- Commit completes.
- `/v1/audit` confirms metadata-only import audit events.
- Post-import logs contain no tokens, backup JSON, raw case payloads, OCR, notes, attachments, screenshots, or patient identifiers.
- Import flag is turned off again unless the owner explicitly approves keeping it enabled.

## Validation

Local implementation checks:

```powershell
cd sync-backend
npm test -- iphoneImportSmoke
npm test -- iphoneImportSession
npm test -- iphoneBackupImport
npm test
npm run build
npm audit --audit-level=high

cd ..\web
npm test
npm run build
npm audit --audit-level=high

cd ..
docker compose -f docker-compose.web-sync.yml config
git diff --check
```

Use synthetic backup fixtures only in tests and examples.
