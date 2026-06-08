# LabWorkLog Row Sync And Import Contract

Generated: 2026-06-08

This contract defines the future row-level web/backend projection for iPhone `LabWorkLog` records. It is documentation only: it does not add backend tables, web routes, iPhone sync behavior, import behavior, SwiftData schema, production gates, or PHI approval.

## Current Boundary

The existing iPhone app is the source of truth for row-level in-house lab work. The web app currently shows only snapshot-backed in-house lab counts from `IPhoneDashboardSnapshot`. The one-time iPhone web upload still exports CDL case metadata only, and the backend import still imports CDL case records only.

The local `.ccmbackup` package can contain full `BackupPayload.LabWorkRecord` rows, but that backup shape is not the web contract. A future lab import or sync implementation must project lab rows into the smaller contract below before validation, storage, audit, or display. Do not import the full backup lab row into the web backend.

For the safe route, storage, import, and audit sequence that follows this projection, use `docs/in-house-lab-runtime-plan.md` before any code creates lab row routes or backend storage.

## Transport Shape

Use the same stable-envelope pattern as CDL sync so import and sync can share validation:

```json
{
  "contractVersion": 1,
  "recordType": "labWorkLog",
  "record": {
    "id": "00000000-0000-0000-0000-000000000000",
    "source": "inHouseLab",
    "status": "received",
    "doctorName": "Synthetic Doctor",
    "patientDisplayKey": "SYNTHETIC, S0000",
    "taskTypeKeys": ["customTray"],
    "primaryTaskTypeKey": "customTray",
    "workUnitCount": 1,
    "batchWorkCount": 1,
    "receivedAt": "2026-06-08T13:00:00.000Z",
    "dueAt": "2026-06-10T13:00:00.000Z",
    "startedAt": null,
    "pausedAt": null,
    "completedAt": null,
    "pausedDurationSeconds": 0,
    "pauseIntervals": [],
    "activeTaskStepKey": null,
    "activeTaskStepStartedAt": null,
    "autoResumeAt": null,
    "taskStepTimings": [],
    "linkedCDLCaseNumber": null,
    "createdByTech": "Synthetic Tech",
    "completedByTech": null,
    "createdAt": "2026-06-08T13:00:00.000Z",
    "updatedAt": "2026-06-08T13:00:00.000Z",
    "isArchived": false
  },
  "sync": {
    "stableId": "00000000-0000-0000-0000-000000000000",
    "syncVersion": 1,
    "baseSyncVersion": 0,
    "createdAt": "2026-06-08T13:00:00.000Z",
    "updatedAt": "2026-06-08T13:00:00.000Z",
    "deletedAt": null,
    "lastSyncedAt": null,
    "updateSource": "iphone",
    "sourceDeviceId": "synthetic-device-id",
    "updatedByUserId": null,
    "conflict": null
  }
}
```

The sample uses synthetic values only. `patientDisplayKey` is clinical context and must never appear in raw logs, screenshots, support tickets, ChatGPT messages, or audit payload values.

## Sync Metadata

| API field | Type | Required | iPhone source | Notes |
|---|---|---:|---|---|
| `contractVersion` | integer | yes | DTO constant | Starts at `1`; increment only for breaking changes. |
| `recordType` | string | yes | DTO constant | Must be `labWorkLog`. |
| `stableId` | UUID string | yes | `LabWorkLog.id` | Primary sync/import identity. |
| `syncVersion` | integer | yes | future backend metadata | Monotonic backend version for conflict checks. |
| `baseSyncVersion` | integer/null | yes for writes | future sidecar metadata | Client version edited from. |
| `createdAt` | ISO string | yes | `LabWorkLog.createdAt` | Preserve original row creation time. |
| `updatedAt` | ISO string | yes | `LabWorkLog.updatedAt` | Drives freshness and conflict decisions. |
| `deletedAt` | ISO string/null | no | future backend metadata | Use soft delete/archive only. |
| `lastSyncedAt` | ISO string/null | no | future sidecar metadata | Local observation only. |
| `updateSource` | enum | yes | DTO value | Allowed values: `iphone`, `web`, `backend-import`, `admin-repair`, `backup-restore`. |
| `sourceDeviceId` | string/null | no | future client metadata | Pseudonymous device/client ID, not a secret. |
| `updatedByUserId` | string/null | no | backend auth metadata | Required before web editing. |
| `conflict` | object/null | no | backend conflict metadata | Use safe changed-field names only. |

## Row Field Mapping

| SwiftData field | JSON field | Type | Required | Web use | Notes |
|---|---|---|---:|---|---|
| `id` | `id` | UUID string | yes | row identity | Must match `sync.stableId`. |
| `sourceKey` | `source` | enum | yes | filtering | Read-only discriminator. Must be `inHouseLab` for this contract and must not be web-editable client input. |
| `statusKey` | `status` | enum | yes | queue state | Allowed values: `received`, `inProgress`, `onHold`, `sentOut`, `completed`, `cancelled`. |
| `doctorName` | `doctorName` | string | yes | grouping/reporting | Trim and cap length. Use synthetic values in tests. |
| `patientDisplayKey` | `patientDisplayKey` | string | yes | row reconciliation | Sensitive clinical context. Display only behind approved auth and never log raw values. |
| `taskTypeKeys` | `taskTypeKeys` | string array | yes | workload grouping | Keep unique, non-empty keys. Unknown custom keys require a separate label/settings contract before production use. |
| `primaryTaskTypeKey` | `primaryTaskTypeKey` | string/null | no | summary label | Must be one of `taskTypeKeys` when present. |
| `workUnitCount` | `workUnitCount` | integer/null | no | workload/timing | Normalize to at least `1` when present. |
| `batchWorkCount` | `batchWorkCount` | integer/null | no | timing | Normalize to at least `1` when present. |
| `receivedAt` | `receivedAt` | ISO string | yes | queue ordering | Required for open lab work. |
| `dueAt` | `dueAt` | ISO string/null | no | overdue queue | Drives overdue lab work. |
| `startedAt` | `startedAt` | ISO string/null | no | timing | Do not infer a start time on import. |
| `pausedAt` | `pausedAt` | ISO string/null | no | timing | Present only for active holds. |
| `completedAt` | `completedAt` | ISO string/null | no | reporting | Required when status is `completed` if known. |
| `pausedDurationSeconds` | `pausedDurationSeconds` | number/null | no | timing summary | Non-negative; do not expose raw pause notes because none are in the row contract. |
| derived `pauseIntervals` | `pauseIntervals` | bounded object array | no | timing detail | Use normalized objects `{ startedAt, endedAt }`; do not expose raw `pauseIntervalRecords` strings. |
| `activeTaskStepKey` | `activeTaskStepKey` | string/null | no | timer state | Must be one of `taskTypeKeys` when present. |
| `activeTaskStepStartedAt` | `activeTaskStepStartedAt` | ISO string/null | no | timer state | Present only with an active step. |
| `autoResumeAt` | `autoResumeAt` | ISO string/null | no | hold state | Future UI may show an auto-resume hint. |
| derived `taskStepTimings` | `taskStepTimings` | bounded object array | no | timing detail | Use normalized objects `{ taskKey, completedAt, durationMinutes }`; do not expose raw `taskStepTimingRecords` strings. |
| `linkedCDLCaseNumber` | `linkedCDLCaseNumber` | string/null | no | reconciliation | Optional cross-workflow reference. |
| `createdByTech` | `createdByTech` | string/null | no | ownership | Staff display value; safe changed-field audit only. |
| `completedByTech` | `completedByTech` | string/null | no | ownership | Staff display value; safe changed-field audit only. |
| `createdAt` | `createdAt` | ISO string | yes | audit/freshness | Existing model timestamp. |
| `updatedAt` | `updatedAt` | ISO string | yes | sync conflict | Existing model timestamp. |
| `isArchived` | `isArchived` | boolean | yes | active/archive split | Web delete behavior must be archive/soft-delete only. |

## Explicitly Excluded Fields

These iPhone or backup fields stay out of the first row-level web/backend contract:

| Field or data class | Reason |
|---|---|
| `instructionNote` | Free text can contain PHI, instructions, and context that need separate policy, redaction, and log-review approval. |
| `cardPhotoRelativePath` | File reference for case-card photos. Image/file sync is excluded. |
| card photos and image payloads | Binary/image payload handling needs separate storage, auth, audit, retention, and BAA review. |
| raw scan text, OCR output, barcode raw input, parser evidence | Raw evidence can contain PHI and must not be copied into web logs or import previews. |
| `patientRecordID` | Local SwiftData relationship ID; not portable web identity. |
| raw `pauseIntervalRecords` strings | Local encoded storage detail. Use normalized timing summaries only. |
| raw `taskStepTimingRecords` strings | Local encoded storage detail. Use bounded normalized `taskStepTimings` only. |
| custom task label/settings tables | Needs a separate settings contract before unknown labels can become web-authoritative. |
| full `.ccmbackup` package payloads | Backup packages include unrelated records and excluded fields. The web contract must accept only the projected lab row. |

## Validation Rules

- Reject unknown `recordType` values and any `recordType` other than `labWorkLog`.
- Reject statuses outside `received`, `inProgress`, `onHold`, `sentOut`, `completed`, and `cancelled`.
- Reject any row where `source` is not `inHouseLab`.
- Validate dates as ISO 8601 strings or explicit `null`.
- Bound strings before storage: doctor, patient display key, linked case number, and technician fields must be trimmed and length-capped.
- Bound arrays: `taskTypeKeys` must be non-empty, unique, and small; `pauseIntervals` and `taskStepTimings` must be small enough for row-level UI and audit-safe validation.
- Bound numbers: workload counts must be positive integers; durations must be non-negative finite numbers.
- Reject direct full-backup lab rows that contain excluded fields unless the importer explicitly projects them into this contract first and drops excluded values before validation.
- Keep dry-run summaries count-only. They may report how many lab rows were found, accepted, skipped, conflicted, or excluded, but must not echo raw row payloads.

## Backend And Web Gates

The first runtime implementation after this contract should be a disabled-by-default backend validation and web type slice. It should not create production lab storage or editing by itself. Lab rows need lab-specific gates, such as `LAB_WORKLOG_SYNC_ENABLED=false` and/or `LAB_WORKLOG_IMPORT_ENABLED=false`; do not reuse CDL sync/import flags for lab row behavior.

Before row-level lab import or sync can be enabled:

- A disabled feature flag must protect every lab row import or sync route.
- Routes must require the same approved auth posture as CDL sync/import.
- The first web UI must be read-only unless edit auth, changed-field audit, conflict handling, and rollback behavior are implemented together.
- Import commit and sync push must write metadata-only audit events with action names, record IDs, actor role, timestamps, and safe changed-field names only.
- Conflict responses must use field names, versions, timestamps, and source labels. They must not include notes, photos, raw scan text, OCR evidence, tokens, backup JSON, or raw old/new values in logs.
- Production PHI use still requires the existing owner/business GO gates and production preflight evidence.

## Acceptance Tests For The Next Slice

The next implementation slice should add shared backend/web validation for this projection without enabling routes or storage. Tests should prove:

- `recordType: "labWorkLog"` and `contractVersion: 1` are accepted for a synthetic row.
- All six status keys validate, and unknown statuses fail.
- `sync.stableId` must match `record.id`, unknown fields must fail, and lab routes must return disabled `404` until the lab-specific gate is intentionally opened.
- Excluded fields such as `instructionNote`, `cardPhotoRelativePath`, raw scan text, OCR output, image payloads, and full backup package records are rejected or dropped before validation.
- Dry-run summaries stay count-only and do not echo raw row JSON.
- Audit fixtures contain changed-field names only.
- The current iPhone upload metadata path remains CDL-only until a later approved lab import/sync implementation changes it intentionally.
