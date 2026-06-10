# Device-Owned Records Sync Contracts

Generated: 2026-06-10

This contract defines future web/backend projections for four iPhone-owned record types: Patient, TaskItem (case management tasks), OperationalAsset (equipment register), and DoctorContact. It is documentation only. It does not add backend tables, web routes, iPhone sync behavior, or production gates.

The envelope shape, sync-metadata conventions, and sequencing rules mirror the established `labWorkLog` and `cdlCaseLog` contracts. See `sync-backend/src/validation/labWorkLog.ts` for the reference validation pattern.

## Current Boundary

The iPhone app is the source of truth for all four record types. The web app currently has no read or write paths for Patient, TaskItem, or OperationalAsset records. DoctorContact email addresses are used today by iOS report-delivery features but are not available on the web — the web Email buttons for doctor report delivery have an empty `To:` field because the web backend has no copy of those addresses. This contract describes the minimum sync projection to close that gap for each record type, while keeping PHI out of the backend until the full PHI GO gate is cleared.

For CDL case sync sequencing and the existing import/sync gate pattern, see `docs/web-sync/implementation-plan.md` and the CDL data contract.

## Shared Transport Envelope Shape

All four projections use the same stable-envelope pattern:

```json
{
  "contractVersion": 1,
  "recordType": "<recordType>",
  "record": { ... },
  "sync": {
    "stableId": "00000000-0000-0000-0000-000000000000",
    "syncVersion": 1,
    "baseSyncVersion": 0,
    "createdAt": "2026-06-10T13:00:00.000Z",
    "updatedAt": "2026-06-10T13:00:00.000Z",
    "deletedAt": null,
    "lastSyncedAt": null,
    "updateSource": "iphone",
    "sourceDeviceId": "synthetic-device-id",
    "updatedByUserId": null,
    "conflict": null
  }
}
```

The `sync` envelope definition is identical to the `labWorkLog` contract. See `sync-backend/src/validation/labWorkLog.ts` for `labWorkLogSyncSchema`. Future record-type validation files must import or replicate the same shape.

## Shared Sync Metadata

| API field | Type | Required | Source | Notes |
|---|---|---:|---|---|
| `contractVersion` | integer | yes | DTO constant | Starts at `1`; increment only for breaking changes. |
| `recordType` | string | yes | DTO constant | One of `patient`, `taskItem`, `operationalAsset`, `doctorContact`. |
| `stableId` | UUID string | yes | Record `.id` | Must match `record.id`. Primary idempotent-upsert key. |
| `syncVersion` | integer | yes | backend metadata | Monotonic backend version for conflict checks. |
| `baseSyncVersion` | integer/null | yes for writes | sidecar metadata | Client version edited from. |
| `createdAt` | ISO string | yes | record `.createdAt` | Preserve original creation time. |
| `updatedAt` | ISO string | yes | record `.updatedAt` | Drives freshness and conflict decisions. |
| `deletedAt` | ISO string/null | no | backend metadata | Soft delete only. |
| `lastSyncedAt` | ISO string/null | no | sidecar metadata | Local observation only. |
| `updateSource` | enum | yes | DTO value | Allowed values: `iphone`, `web`, `backend-import`, `admin-repair`, `backup-restore`. |
| `sourceDeviceId` | string/null | no | client metadata | Pseudonymous device ID, not a secret. |
| `updatedByUserId` | string/null | no | backend auth | Required before web editing. |
| `conflict` | object/null | no | backend metadata | Safe changed-field names only. No raw values, no PHI. |

Batch envelopes follow the same `{ "<recordTypePlural>": [...] }` pattern with `min(1).max(100)` bounds per record type.

---

## 1. Patient

### Why It Matters For Fallback

The web CDL case view today uses a `patientDisplayKey` field in the format `LASTNAME INITIAL LAST4` (derived from `Patient.displayLabel`). The Patient record itself is iPhone-only; the web does not hold `dateOfBirth`, `phone`, `email`, insurance, or any identity beyond that display key. Syncing a metadata-only Patient projection would allow the web to resolve display keys to UUIDs for cross-record linking and provide risk-level filtering for case queues — without storing full identity.

### Record Type

`patient`

### Projected Fields

| SwiftData field | JSON field | Type | Required | Web use | Notes |
|---|---|---|---:|---|---|
| `id` | `id` | UUID string | yes | row identity | Must match `sync.stableId`. |
| `last4` | `last4` | string | yes | display key component | Trim; max 10 chars. Not a full identifier alone. |
| `risk` | `riskLevel` | enum string | yes | risk queue filtering | Values: `low`, `medium`, `high`. |
| `createdAt` | `createdAt` | ISO string | yes | audit/freshness | Existing model timestamp. |
| `updatedAt` | `updatedAt` | ISO string | yes | sync conflict | Existing model timestamp. |
| derived `displayKey` | `displayKey` | string | yes | display label | Format: `LASTNAME INITIAL LAST4` — the ceiling for patient identity on this contract. Equivalent to `Patient.displayLabel`. Trim and cap at 120 chars. |

The `displayKey` is the only patient-identity field in this projection. It is the same format already present in `labWorkLog.patientDisplayKey` and CDL case rows. No fuller identity is permitted in this contract.

### Explicitly Excluded Fields

| Field | Reason |
|---|---|
| `firstName` | PHI. Full first name is excluded; only the initial is permitted inside `displayKey`. |
| `lastName` | PHI. Full last name is excluded; only the uppercased last name is permitted inside `displayKey`. |
| `dateOfBirth` | PHI. Date of birth is never included in web sync without a separate PHI GO approval. |
| `phone` | PHI. Optional contact field; excluded. |
| `email` | PHI. Optional contact field; excluded. |
| `insurance` | PHI. Insurance carrier field; excluded. |
| case notes, case photos, appointments | Related PHI records. Excluded from this projection; each needs its own scoped contract. |

### Sample Envelope

```json
{
  "contractVersion": 1,
  "recordType": "patient",
  "record": {
    "id": "00000000-0000-0000-0000-000000000000",
    "last4": "0000",
    "riskLevel": "low",
    "displayKey": "SYNTHETIC, S0000",
    "createdAt": "2026-06-10T13:00:00.000Z",
    "updatedAt": "2026-06-10T13:00:00.000Z"
  },
  "sync": {
    "stableId": "00000000-0000-0000-0000-000000000000",
    "syncVersion": 1,
    "baseSyncVersion": 0,
    "createdAt": "2026-06-10T13:00:00.000Z",
    "updatedAt": "2026-06-10T13:00:00.000Z",
    "deletedAt": null,
    "lastSyncedAt": null,
    "updateSource": "iphone",
    "sourceDeviceId": "synthetic-device-id",
    "updatedByUserId": null,
    "conflict": null
  }
}
```

All values are synthetic. `displayKey` is clinical context and must never appear in raw logs, support tickets, or audit payload values.

### Validation Rules

- Reject `recordType` values other than `patient`.
- `riskLevel` must be one of `low`, `medium`, `high`.
- `displayKey` must be trimmed and non-empty; max 120 chars. Must not contain newlines or control characters.
- `last4` must be trimmed and non-empty; max 10 chars.
- `stableId` must match `record.id`.
- Unknown fields must be rejected (strict schema).

### Gate Flag

`PATIENT_SYNC_ENABLED=false`. Do not reuse CDL or lab flags for patient sync behavior.

### Sequencing

1. Contract (this document).
2. Backend Zod validation schema (no routes or tables).
3. Schema-only migration — a nullable `patients` table with only the projected columns.
4. Disabled-by-default read route behind the gate flag.
5. Read-only web view: resolve `displayKey` for cross-record linking; show risk level.
6. Gated writes: editing restricted until changed-field audit, conflict handling, and PHI GO approval are in place.

---

## 2. TaskItem

### Why It Matters For Fallback

Case management tasks are iPhone-only today. A web task view would let staff review pending and in-progress tasks without the iPhone. Task assignments by `patientID` UUID allow cross-referencing against synced Patient records. The `title` field is explicitly excluded in this first projection because it is free-text that can contain PHI.

### Record Type

`taskItem`

### Projected Fields

| SwiftData field | JSON field | Type | Required | Web use | Notes |
|---|---|---|---:|---|---|
| `id` | `id` | UUID string | yes | row identity | Must match `sync.stableId`. |
| `patientID` | `patientId` | UUID string/null | no | cross-record link | Foreign key to a synced Patient record. Nullable if unassigned. |
| `dueDate` | `dueDate` | ISO string/null | no | queue/overdue | Nullable. |
| `status` | `status` | enum string | yes | queue state | Values: `pending`, `inProgress`, `completed`, `canceled`. |
| `createdAt` | `createdAt` | ISO string | yes | audit/freshness | Existing model timestamp. |
| `updatedAt` | `updatedAt` | ISO string | yes | sync conflict | Existing model timestamp. |

### Explicitly Excluded Fields

| Field | Reason |
|---|---|
| `title` | Free-text field. Can contain patient names, clinical context, or sensitive instructions. Excluded pending separate PHI approval and redaction review. |

### Sample Envelope

```json
{
  "contractVersion": 1,
  "recordType": "taskItem",
  "record": {
    "id": "00000000-0000-0000-0000-000000000000",
    "patientId": null,
    "dueDate": null,
    "status": "pending",
    "createdAt": "2026-06-10T13:00:00.000Z",
    "updatedAt": "2026-06-10T13:00:00.000Z"
  },
  "sync": {
    "stableId": "00000000-0000-0000-0000-000000000000",
    "syncVersion": 1,
    "baseSyncVersion": 0,
    "createdAt": "2026-06-10T13:00:00.000Z",
    "updatedAt": "2026-06-10T13:00:00.000Z",
    "deletedAt": null,
    "lastSyncedAt": null,
    "updateSource": "iphone",
    "sourceDeviceId": "synthetic-device-id",
    "updatedByUserId": null,
    "conflict": null
  }
}
```

### Validation Rules

- Reject `recordType` values other than `taskItem`.
- `status` must be one of `pending`, `inProgress`, `completed`, `canceled`.
- `patientId` must be a UUID string or `null`.
- `dueDate` must be an ISO 8601 string or `null`.
- `stableId` must match `record.id`.
- Unknown fields must be rejected (strict schema).

### Gate Flag

`TASK_ITEM_SYNC_ENABLED=false`. Do not reuse CDL or lab flags.

### Sequencing

1. Contract (this document).
2. Backend Zod validation schema (no routes or tables).
3. Schema-only migration — a `task_items` table with only projected columns.
4. Disabled-by-default read route behind the gate flag.
5. Read-only web view: pending/in-progress task counts, due-date queue, patient cross-link.
6. Gated writes: title inclusion requires PHI GO approval before the field can appear in this contract.

---

## 3. OperationalAsset

### Why It Matters For Fallback

The equipment register is iPhone-only today. The web settings panel currently shows a navigation link to the equipment register but has no data. A minimal sync projection would allow the web to show due-now/due-soon/missing counts (mirroring the existing iOS settings status pills) and a read-only register view, enabling clinic administrators to check calibration and PM due dates from a desktop browser.

### Record Type

`operationalAsset`

### Projected Fields

| SwiftData field | JSON field | Type | Required | Web use | Notes |
|---|---|---|---:|---|---|
| `id` | `id` | UUID string | yes | row identity | Must match `sync.stableId`. |
| `templateKey` | `templateKey` | string/null | no | starter-record identity | Optional. Trim; max 120 chars. |
| `name` | `name` | string | yes | display label | Trim; max 200 chars. Asset names are operational, not clinical. |
| `categoryKey` | `categoryKey` | enum string | yes | filtering/grouping | Values: `scanner`, `labEquipment`, `millingPrinting`, `imaging`, `softwareLicense`, `operationalSystem`, `other`. |
| `statusKey` | `statusKey` | enum string | yes | active/inactive filtering | Values: `active`, `monitorOnly`, `inactive`. |
| `manufacturer` | `manufacturer` | string/null | no | equipment detail | Trim; max 200 chars. |
| `modelName` | `modelName` | string/null | no | equipment detail | Trim; max 200 chars. |
| `serialNumber` | `serialNumber` | string/null | no | equipment identity | Trim; max 120 chars. |
| `assetTag` | `assetTag` | string/null | no | equipment identity | Trim; max 120 chars. |
| `location` | `location` | string/null | no | display/filtering | Trim; max 200 chars. |
| `systemURL` | `systemURL` | string/null | no | software/system link | Trim; max 500 chars. Must be https or null when present. |
| `vendorName` | `vendorName` | string/null | no | vendor reference | Trim; max 200 chars. |
| `installedAt` | `installedAt` | ISO string/null | no | equipment age | Date only used for display. |
| `calibrationDueAt` | `calibrationDueAt` | ISO string/null | no | due-date queue | Drives due-now/due-soon calculation. |
| `preventiveMaintenanceDueAt` | `preventiveMaintenanceDueAt` | ISO string/null | no | due-date queue | Drives due-now/due-soon calculation. |
| `serviceFollowUpAt` | `serviceFollowUpAt` | ISO string/null | no | due-date queue | Drives due-now/due-soon calculation. |
| `warrantyExpiresAt` | `warrantyExpiresAt` | ISO string/null | no | due-date queue | Drives due-now/due-soon calculation. |
| `licenseRenewsAt` | `licenseRenewsAt` | ISO string/null | no | due-date queue | Drives due-now/due-soon calculation. |
| `recordReviewDueAt` | `recordReviewDueAt` | ISO string/null | no | due-date queue | Drives due-now/due-soon calculation. |
| `serviceTicketReference` | `serviceTicketReference` | string/null | no | service tracking | Trim; max 120 chars. |
| `repeatedIssueCount` | `repeatedIssueCount` | integer | yes | reliability flag | Non-negative integer. |
| `createdAt` | `createdAt` | ISO string | yes | audit/freshness | Existing model timestamp. |
| `updatedAt` | `updatedAt` | ISO string | yes | sync conflict | Existing model timestamp. |

### Explicitly Excluded Fields

| Field | Reason |
|---|---|
| `serviceContact` | Free-text contact field classified as `phi-or-sensitive`. May contain individual staff names, direct lines, or personal contact details. Excluded pending owner review. |
| `internalOwner` | Free-text staff name classified as `phi-or-sensitive`. Excluded pending owner review. |
| `billingOwner` | Free-text staff name classified as `phi-or-sensitive`. Excluded pending owner review. |
| `backupOwner` | Free-text staff name classified as `phi-or-sensitive`. Excluded pending owner review. |
| `repeatedIssueSummary` | Free-text issue summary classified as `phi-or-sensitive`. May contain clinical context or vendor-sensitive detail. Excluded pending owner review. |
| `notes` | Free-text field classified as `phi-or-sensitive`. May contain operational or clinical context. Excluded pending owner review. |

Note: the recon agent classified `serviceContact`, `internalOwner`, `billingOwner`, `backupOwner`, `repeatedIssueSummary`, and `notes` as `phi-or-sensitive`. The Swift model confirms these are all `String?` free-text fields. The classification is verified and correct.

### Sample Envelope

```json
{
  "contractVersion": 1,
  "recordType": "operationalAsset",
  "record": {
    "id": "00000000-0000-0000-0000-000000000000",
    "templateKey": "scanner-keyboard-wedge",
    "name": "Synthetic Scanner",
    "categoryKey": "scanner",
    "statusKey": "active",
    "manufacturer": null,
    "modelName": null,
    "serialNumber": null,
    "assetTag": null,
    "location": null,
    "systemURL": null,
    "vendorName": null,
    "installedAt": null,
    "calibrationDueAt": null,
    "preventiveMaintenanceDueAt": null,
    "serviceFollowUpAt": null,
    "warrantyExpiresAt": null,
    "licenseRenewsAt": null,
    "recordReviewDueAt": null,
    "serviceTicketReference": null,
    "repeatedIssueCount": 0,
    "createdAt": "2026-06-10T13:00:00.000Z",
    "updatedAt": "2026-06-10T13:00:00.000Z"
  },
  "sync": {
    "stableId": "00000000-0000-0000-0000-000000000000",
    "syncVersion": 1,
    "baseSyncVersion": 0,
    "createdAt": "2026-06-10T13:00:00.000Z",
    "updatedAt": "2026-06-10T13:00:00.000Z",
    "deletedAt": null,
    "lastSyncedAt": null,
    "updateSource": "iphone",
    "sourceDeviceId": "synthetic-device-id",
    "updatedByUserId": null,
    "conflict": null
  }
}
```

### Validation Rules

- Reject `recordType` values other than `operationalAsset`.
- `categoryKey` must be one of `scanner`, `labEquipment`, `millingPrinting`, `imaging`, `softwareLicense`, `operationalSystem`, `other`.
- `statusKey` must be one of `active`, `monitorOnly`, `inactive`.
- `systemURL` when non-null must be a valid URL starting with `https`.
- `repeatedIssueCount` must be a non-negative integer.
- All date fields must be ISO 8601 strings or `null`.
- All string fields must be trimmed and within stated length limits.
- `stableId` must match `record.id`.
- Unknown fields must be rejected (strict schema). Excluded free-text fields rejected if present.

### Gate Flag

`OPERATIONAL_ASSET_SYNC_ENABLED=false`. Do not reuse CDL or lab flags.

### Sequencing

1. Contract (this document).
2. Backend Zod validation schema (no routes or tables).
3. Schema-only migration — an `operational_assets` table with only projected columns.
4. Disabled-by-default read route behind the gate flag.
5. Read-only web equipment register: due-now/due-soon/missing counts matching iOS settings pills; register list; reminder state per record.
6. Gated writes: excluded free-text fields (`serviceContact`, `internalOwner`, `billingOwner`, `backupOwner`, `notes`, `repeatedIssueSummary`) require separate owner review before inclusion.

---

## 4. DoctorContact

### Why It Matters For Fallback

DoctorContact email addresses (`emailTo`, `emailCC`) are the `To:` and `CC:` values for doctor daily report emails. Today the web Email buttons for doctor report delivery have an empty `To:` field because those addresses live only on the iPhone. Syncing the DoctorContact projection closes that gap: the web can pre-fill the `To:` field from the synced email, eliminating manual re-entry. This is the highest-value record type for an immediate first web-sync slice because the gap is visible to every user who clicks Email on the web app.

### Record Type

`doctorContact`

### Projected Fields

| SwiftData field | JSON field | Type | Required | Web use | Notes |
|---|---|---|---:|---|---|
| `id` | `id` | UUID string | yes | row identity | Must match `sync.stableId`. |
| `name` | `doctorDisplayName` | string | yes | join key to case provider names; mailto prefill lookup | Trim; min 1; max 160 chars (same bound as the CDL row `providerName`). Amended 2026-06-10: provider display names already sync to the backend on every CDL case row (`record.providerName`) and render on the web Doctors page, so projecting the same display name here adds no new exposure class and is required to join a contact to a provider for `To:` prefill. |
| `emailTo` | `emailTo` | string | yes | `To:` prefill for report email | Primary recipient. Trim; max 200 chars. Validated as email format. |
| `emailCC` | `emailCC` | string/null | no | `CC:` prefill for report email | Optional second recipient. Trim; max 200 chars. Validated as email format when present. |
| `sendDailyReport` | `sendDailyReport` | boolean | yes | active/paused display | Controls whether the contact appears in active delivery lists. |
| `preferredTimezone` | `preferredTimezone` | string/null | no | report scheduling | IANA timezone identifier, e.g. `America/Chicago`. Validated against known identifiers. Max 80 chars. |
| `createdAt` | `createdAt` | ISO string | yes | audit/freshness | Existing model timestamp. |
| `updatedAt` | `updatedAt` | ISO string | yes | sync conflict | Existing model timestamp. |

### Explicitly Excluded Fields

| Field | Reason |
|---|---|
| `phone` | Optional staff contact phone number. Not needed for web report-delivery prefill. Excluded. |

Note on recon correction and 2026-06-10 amendment: the recon agent classified `name` as `phi-or-sensitive` and the first draft excluded it. Integration review reversed that for the projection AS `doctorDisplayName` because the identical data (provider display names) already syncs on every CDL case row and renders on the web Doctors page; excluding it here would not reduce exposure but would make contact-to-provider joining impossible. Patient-linked free text remains excluded.

### Sample Envelope

```json
{
  "contractVersion": 1,
  "recordType": "doctorContact",
  "record": {
    "id": "00000000-0000-0000-0000-000000000000",
    "doctorDisplayName": "Dr Synthetic",
    "emailTo": "synthetic-doctor@example.test",
    "emailCC": null,
    "sendDailyReport": true,
    "preferredTimezone": "America/Chicago",
    "createdAt": "2026-06-10T13:00:00.000Z",
    "updatedAt": "2026-06-10T13:00:00.000Z"
  },
  "sync": {
    "stableId": "00000000-0000-0000-0000-000000000000",
    "syncVersion": 1,
    "baseSyncVersion": 0,
    "createdAt": "2026-06-10T13:00:00.000Z",
    "updatedAt": "2026-06-10T13:00:00.000Z",
    "deletedAt": null,
    "lastSyncedAt": null,
    "updateSource": "iphone",
    "sourceDeviceId": "synthetic-device-id",
    "updatedByUserId": null,
    "conflict": null
  }
}
```

### Validation Rules

- Reject `recordType` values other than `doctorContact`.
- `emailTo` must be a non-empty trimmed string matching a basic email format; max 200 chars.
- `emailCC` when non-null must match a basic email format; max 200 chars.
- `preferredTimezone` when non-null must be a valid IANA timezone identifier string; max 80 chars.
- `sendDailyReport` must be a boolean.
- `stableId` must match `record.id`.
- Unknown fields must be rejected (strict schema). `name` and `phone` are rejected if present.

### Gate Flag

`DOCTOR_CONTACT_SYNC_ENABLED=false`. Do not reuse CDL or lab flags.

### Sequencing

1. Contract (this document).
2. Backend Zod validation schema (no routes or tables).
3. Schema-only migration — a `doctor_contacts` table with only projected columns.
4. Disabled-by-default read route behind the gate flag.
5. Read-only web use: pre-fill `To:` and `CC:` email fields in web doctor report delivery; show `sendDailyReport` active/paused status.
6. Gated writes: editing email or timezone on the web requires changed-field audit and conflict handling. `name` inclusion requires a separate owner-approved slice.

---

## Cross-Cutting Rules (All Four Record Types)

- All routes must be disabled by default behind their respective gate flags.
- Routes must require the same approved auth posture as CDL sync/import routes.
- The first web UI per record type must be read-only.
- Idempotent upsert keyed by `sync.stableId` (= `record.id`).
- Import commit and sync push must write metadata-only audit events: action name, record ID, actor role, timestamp, safe changed-field names only. No raw old/new values, no PHI, no free-text field values in audit logs.
- Conflict responses must use field names, versions, timestamps, and source labels only. They must not include excluded fields, free text, or raw payload values.
- Dry-run summaries are count-only. They may report how many records were accepted, skipped, conflicted, or excluded, but must not echo raw record payloads.
- Production PHI use still requires the existing owner/business GO gates and production preflight evidence.
- Batch limits: `min(1).max(50)` per batch for all four record types (smaller than the `labWorkLog` limit of 100, reflecting the lower expected record counts).

## Acceptance Tests For The Next Slice

Each next slice should add shared validation for the projection without enabling routes or storage. Tests should prove:

- `recordType` and `contractVersion: 1` are accepted for a synthetic row for each type.
- All valid enum values validate; unknown enum values fail.
- `sync.stableId` must match `record.id`; unknown fields must fail; routes must return `404` (disabled) until the type-specific gate is opened.
- Excluded fields (free-text, PHI fields) are rejected or stripped before validation.
- Email format validation rejects malformed addresses for DoctorContact.
- Dry-run summaries stay count-only.
- Audit fixtures contain changed-field names only.
- The existing CDL and lab sync paths are not affected.
