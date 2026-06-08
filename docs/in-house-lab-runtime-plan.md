# In-House Lab Row Runtime Plan

Generated: 2026-06-08

This plan defines the safe runtime sequence for adding row-level `LabWorkLog` routes, import, storage, and audit. Current implementation is limited to inert validation, disabled route stubs, production flag gates, and a schema-only storage migration. It does not add enabled routes, import behavior, sync behavior, web row screens, iPhone sync behavior, or PHI approval.

Use this plan after the projection contract in `docs/in-house-lab-row-sync-contract.md` and before any code creates lab row routes or backend storage.

## Current Stop Line

The current product state remains:

- The iPhone app owns row-level `LabWorkLog` data.
- The web app shows only snapshot-backed in-house lab counts.
- The iPhone upload/import path remains CDL-only.
- `sync-backend/src/validation/labWorkLog.ts` validates the future lab row envelope and supplies types for isolated backend seams; lab routes remain disabled.
- `sync-backend/src/routes/labWorkLogs.ts` registers lab sync/import routes. Sync, commit, and session routes still return `404` and do not parse, store, echo, or audit lab payloads. The dry-run route also returns pre-parse `404` unless `LAB_WORKLOG_IMPORT_ENABLED=true`; when explicitly enabled, it requires admin role and returns count-only planner output.
- `sync-backend/src/db/migrations/008_lab_work_logs.sql` creates the approved `lab_work_logs` table and indexes only.
- `sync-backend/src/db/postgres.ts` exposes an isolated `LabWorkLog` row mapper/store seam for approved projection fields only; no route, import, sync, web UI, or production path calls it yet.
- `sync-backend/src/services/labWorkLogImportPlanner.ts` exposes an isolated dry-run planner that returns counts and rejection categories only; only the gated admin dry-run route calls it. No import session, commit path, storage write, audit event, web UI, or production path calls it yet.

Do not add a lab row import commit path, enabled sync behavior, web row list, web edit action, or production enablement until the implementation slice covers the relevant gates and tests below.

## Feature Flags

Lab row runtime behavior needs separate flags from CDL:

```text
LAB_WORKLOG_SYNC_ENABLED=false
LAB_WORKLOG_IMPORT_ENABLED=false
LAB_WORKLOG_IMPORT_SESSION_ENABLED=false
LAB_WORKLOG_SYNC_MAX_BATCH=100
LAB_WORKLOG_SYNC_MAX_BYTES=1048576
LAB_WORKLOG_IMPORT_MAX_BYTES=5242880
```

Do not reuse `IPHONE_BIDIRECTIONAL_SYNC_ENABLED`, `IPHONE_BACKUP_IMPORT_ENABLED`, or `IPHONE_IMPORT_SESSION_ENABLED` for lab row routes. CDL and lab workflows have different risk, field exclusions, storage, audit, and owner-approval needs.

When disabled, lab row sync/import routes must return `404` with `{ "error": "not_found" }` and must not parse, store, echo, or audit request bodies.

## Planned Routes

The first route slice added disabled-by-default routes only, backed by tests. Storage or commit behavior waits for a later slice.

| Route | Required role | Flag | First enabled behavior |
|---|---|---|---|
| `POST /v1/sync/lab-work-logs/pull` | viewer | `LAB_WORKLOG_SYNC_ENABLED` | Pull changed active lab row envelopes and tombstones after an opaque cursor. |
| `POST /v1/sync/lab-work-logs/push` | operator/admin | `LAB_WORKLOG_SYNC_ENABLED` | Accept partial `upsert`/`archive` batches through `labWorkLogEnvelopeSchema`. |
| `POST /v1/imports/lab-work-logs/dry-run` | admin | `LAB_WORKLOG_IMPORT_ENABLED` | Count projected lab rows, invalid rows, conflicts, skipped excluded fields, and warnings only. |
| `POST /v1/imports/lab-work-logs/commit` | admin | `LAB_WORKLOG_IMPORT_ENABLED` | Commit only validated projected lab rows after accepted dry-run semantics exist. |
| `POST /v1/imports/lab-work-logs/sessions` | admin | `LAB_WORKLOG_IMPORT_SESSION_ENABLED` | Optional later one-time upload session for lab rows. |

Do not extend the current CDL import session to lab rows until the lab-specific session flag, count-only summary, one-time code handling, and owner runbook are documented and tested.

## Storage Plan

The first storage migration creates a separate `lab_work_logs` table. Do not store lab rows in `cdl_cases`, and do not store full backup payloads.

Required columns:

- `stable_id uuid primary key`
- `contract_version integer not null check (contract_version = 1)`
- `record_type text not null check (record_type = 'labWorkLog')`
- `source text not null check (source = 'inHouseLab')`
- `status text not null check (status in ('received','inProgress','onHold','sentOut','completed','cancelled'))`
- `doctor_name text not null`
- `patient_display_key text not null`
- `task_type_keys text[] not null`
- `primary_task_type_key text`
- `work_unit_count integer`
- `batch_work_count integer`
- `received_at timestamptz not null`
- `due_at timestamptz`
- `started_at timestamptz`
- `paused_at timestamptz`
- `completed_at timestamptz`
- `paused_duration_seconds double precision`
- `pause_intervals jsonb not null default '[]'::jsonb`
- `active_task_step_key text`
- `active_task_step_started_at timestamptz`
- `auto_resume_at timestamptz`
- `task_step_timings jsonb not null default '[]'::jsonb`
- `linked_cdl_case_number text`
- `created_by_tech text`
- `completed_by_tech text`
- `created_at timestamptz not null`
- `updated_at timestamptz not null`
- `is_archived boolean not null default false`
- `deleted_at timestamptz`
- `last_synced_at timestamptz`
- `sync_version integer not null default 1 check (sync_version >= 1)`
- `base_sync_version integer check (base_sync_version is null or base_sync_version >= 0)`
- `update_source text not null`
- `source_device_id text`
- `updated_by_user_id text`
- `conflict_metadata jsonb`

Recommended indexes:

- `(updated_at desc, stable_id)`
- `(status)`
- `(doctor_name)`
- `(due_at)`
- `(is_archived, deleted_at)`

Explicitly excluded storage columns:

- `instruction_note`
- `card_photo_relative_path`
- image/blob columns
- raw scan text
- OCR/parser evidence
- `patient_record_id`
- raw `pause_interval_records`
- raw `task_step_timing_records`
- full backup package JSON

## Import Plan

Lab import must not silently piggyback on the CDL backup import. A lab import implementation must:

- Read only projected lab rows that satisfy `labWorkLogEnvelopeSchema`, or explicitly project full backup `LabWorkRecord` rows into that schema before validation.
- Drop excluded fields before validation and before any summary or audit event is built.
- Keep dry-run and commit responses count-only.
- Report counts for `recordsFound`, `newRows`, `updates`, `unchanged`, `conflicts`, `skipped`, and `excludedFields`.
- Never echo doctor names, patient display keys, notes, photos, scan text, OCR text, raw JSON, tokens, database URLs, or uploaded filenames in responses or logs.
- Keep the current CDL import/upload path CDL-only until a lab-specific import route is implemented and tested.

## Sync Plan

Lab sync should mirror the CDL compare-and-swap posture but remain separate:

- `pull` is viewer-readable and returns changed row envelopes plus tombstones after an opaque cursor.
- `push` requires operator/admin and accepts bounded batches of `upsert` and `archive`.
- Archive is soft-delete/tombstone only.
- Stale writes return conflicts; repeated identical pushes are idempotent.
- Accepted writes receive backend ordering timestamps for cursor safety.
- Conflict payloads use stable IDs, versions, source labels, timestamps, and safe changed-field names only.
- No push or pull response should include excluded note/photo/raw scan/OCR fields.

## Audit Plan

Add lab-specific audit actions only when routes or storage are added:

```text
lab_work_log_import
lab_work_log_sync_pull
lab_work_log_sync_push
lab_work_log_sync_conflict
lab_work_log_sync_archive
```

Audit events must store actor ID, role, action, record ID, source client, timestamp, and changed field names only. They must not store raw old/new values, patient display keys, instruction notes, card photos, image filenames, raw scan/OCR evidence, full backup JSON, tokens, account identifiers, or database URLs.

If audit actions change, update audit type definitions, migration constraints, migration tests, and log-review docs in the same slice.

## Web Plan

Keep the current web `In-House Lab` page snapshot-only until a read-only lab row API exists.

The first row-level web implementation should be read-only:

- No create/edit/archive/complete controls.
- No notes, card photos, image payloads, raw scan text, or OCR evidence.
- No row-level patient display keys in screenshots, logs, tests, or docs.
- Show disabled or pending states when the lab row feature flag is off.
- Require mobile layout proof before claiming phone-browser parity.

## Test Plan

Before any enabled lab route behavior or wired table write path lands, add tests for:

- Config defaults keep all `LAB_WORKLOG_*` flags disabled. Current coverage: `sync-backend/tests/labWorkLogRoutes.test.ts`.
- Disabled sync/import routes return `404` without body parsing side effects. Current coverage: `sync-backend/tests/labWorkLogRoutes.test.ts`.
- Viewer can pull only when sync is enabled; viewer cannot push or import.
- Operator/admin push roles match the planned route table.
- Admin-only import dry-run and commit match the planned route table.
- Payload and batch caps reject oversized requests.
- `labWorkLogEnvelopeSchema` rejects excluded fields and unknown fields.
- Storage migrations create only the approved columns and indexes. Current coverage: `sync-backend/tests/labWorkLogMigration.test.ts`.
- Postgres row mapping round-trips only approved projection fields. Current coverage: `sync-backend/tests/postgresStore.test.ts`.
- Backup/restore drill docs and tests include the `lab_work_logs` table. Current coverage: `sync-backend/tests/dbRestoreDrill.test.ts`.
- Import dry-run is count-only and does not echo raw lab values. Current coverage: `sync-backend/tests/labWorkLogImportPlanner.test.ts`.
- Audit events contain changed-field names only.
- Production preflight and PHI gate docs keep all lab row flags false unless a separate owner-approved lab window exists. Current coverage: `sync-backend/tests/productionPreflight.test.ts` and `sync-backend/tests/phiProductionGate.test.ts`.
- Web row UI remains absent until a read-only lab row API exists.

## Production Gate

Do not enable lab row sync/import for clinic data until:

- The clean PHI production gate and owner go/no-go requirements are satisfied.
- Backup/restore ownership and rollback steps are documented.
- Lab-specific flags are explicitly approved for the target backend/account/device.
- Production preflight and PHI gate checks include `LAB_WORKLOG_SYNC_ENABLED`, `LAB_WORKLOG_IMPORT_ENABLED`, and `LAB_WORKLOG_IMPORT_SESSION_ENABLED`, and require them to be explicitly false unless `LAB_WORKLOG_OWNER_APPROVED_WINDOW=true` records a separate owner-approved lab row window.
- Log review proves no tokens, raw payloads, notes, photos, OCR text, patient display keys, backup JSON, or database URLs are emitted.
- The web/iPhone target approval is recorded for that exact scope.
