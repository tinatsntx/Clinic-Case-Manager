# Operational Web App Runbook

## Scope

The operational web app provides Chrome access to CDL case dashboard, list, detail, create/edit, archive, audit summary, and conflict-safe sync DTO flows against the new backend API.

The iPhone app remains the source of operational continuity until sync is explicitly enabled in a later, tested iOS PR.

## Local Startup

```powershell
docker compose -f docker-compose.web-sync.yml up --build
```

Open `http://localhost:5173` in Chrome and choose a dev role.

## Health Checks

- `GET http://localhost:8788/health`
- Web app loads dashboard metrics.
- Synthetic cases appear in the CDL case list.
- Operator can create/edit a synthetic case.
- Admin can archive a synthetic case.
- Stale writes return `sync_conflict` instead of silently overwriting.

## Conflict Handling

Every write sends `baseSyncVersion`. The backend rejects stale writes with HTTP `409` and returns:

- `code: sync_conflict`
- `stableId`
- `serverSyncVersion`
- `clientBaseSyncVersion`
- `conflictingFields`
- `serverRecord`
- `attemptedRecord`
- `resolutionRequired: true`

The web app displays the conflict and does not pretend the save succeeded.

## Audit Logging

Backend audit events include:

- actor ID
- role
- action
- record ID
- source client
- timestamp
- changed field names

Audit events do not store full patient identifiers, raw notes, OCR text, attachment contents, bearer tokens, auth headers, or database URLs.

## Rollback

Local/dev rollback:

```powershell
docker compose -f docker-compose.web-sync.yml down
```

To reset synthetic local data:

```powershell
docker compose -f docker-compose.web-sync.yml down -v
docker compose -f docker-compose.web-sync.yml up --build
```

Production rollback before iPhone sync exists:

- Disable web writes by limiting users to viewer access or stopping the backend service.
- Restore the previous backend/web deploy from the hosting provider.
- Do not alter iPhone data; it remains local-only in this PR.

Production rollback after future iPhone sync must require a fresh `.ccmbackup`, restore rehearsal, conflict review, and owner-approved cutoff plan.

## iPhone Next Step

The next iPhone PR should add a disabled-by-default sync settings/client surface only:

- no automatic sync
- no SwiftData migration
- no `ModelContainer` change
- Keychain token storage
- stricter endpoint validation
- test connection only
- unit tests proving no network calls when disabled
