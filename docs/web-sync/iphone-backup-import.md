# iPhone Backup Import For Web Sync

This runbook covers the one-time iPhone backup import bridge for the web sync backend. It is not live iPhone sync, does not enable any iPhone network client, and must stay disabled until the target environment is explicitly approved for the data being imported.

## Safety Status

- `IPHONE_BACKUP_IMPORT_ENABLED=false` by default.
- Import endpoints are admin-only.
- Import is one-way from an exported iPhone backup metadata file into the web backend.
- The iPhone app remains local-first and unchanged by this flow.
- Do not import real clinic data until the PHI production resource gate, owner go/no-go, vendor posture, backup/restore path, log review, and import-specific owner approval are complete.
- Do not upload screenshots, backup packages, raw logs, access tokens, database URLs, or real clinic data to git or issue/PR comments.

## Detected iPhone Backup Format

The current iPhone backup export creates a `.ccmbackup` package. The package contains:

- `metadata.json`: JSON backup metadata and records.
- `images/`: exported image files referenced by metadata.

The current package schema is version `5`. The app also supports older backup metadata versions. The web import accepts JSON metadata with schema versions `1` through `5`.

For the web import, choose `metadata.json` from the `.ccmbackup` package, or choose a legacy JSON backup file. Do not upload image files or the whole backup directory as binary data.

## Imported Scope

The first web import imports CDL case records only.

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
REQUEST_BODY_LIMIT_BYTES=5242880
```

Keep `REQUEST_BODY_LIMIT_BYTES` at least as large as `IPHONE_BACKUP_IMPORT_MAX_BYTES`, because the web app posts the selected JSON metadata to the backend. Keep both values as small as practical for the approved import window.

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
```

Both endpoints require an authenticated `admin` role.

When `IPHONE_BACKUP_IMPORT_ENABLED=false`, the endpoints return `404` so environments that have not approved import do not expose an active import surface.

The dry-run response is count-only:

```json
{
  "source": "iphone_backup",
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

## Import Behavior

- New iPhone cases are inserted into the web backend.
- Re-importing the same backup is idempotent and should report unchanged records rather than creating duplicates.
- Imported records update existing backend records only when the iPhone record is newer than the backend record.
- If the backend record is newer, deleted, or differs at the same timestamp, the import reports a conflict and does not overwrite it.
- Commit creates metadata-only audit events with action `iphone_backup_import`.
- Audit events store actor ID, role, action, record ID, source client, timestamp, and changed field names only.
- The importer does not hard-delete records.

## Web Flow

Admins see `Import Backup` in the web app navigation.

The page flow is:

1. Choose `metadata.json` from a `.ccmbackup` package or a legacy JSON backup file.
2. Run `Preview import`.
3. Review the count-only summary and warnings.
4. Run `Import cases` only after the dry-run summary is acceptable.

The UI must not display raw patient names, raw notes, OCR text, attachments, photos, tokens, or raw JSON payloads.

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
