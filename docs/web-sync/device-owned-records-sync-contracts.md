# Device-Owned Records Sync Contracts

Created 2026-06-10. Updated for Stage 2 on 2026-11-28.

This contract describes four v1 projections and the Stage 2 server-authoritative write protocol. Rollout is gated per record type.

## Current Boundary

Patient, task and equipment retain their limited device-record projections. Doctor contacts are clinic-wide and server-owned under D6. Under D7, the patient projection is limited to displayKey, last 4 digits and risk only, plus envelope identity and timestamps. Production PHI use still requires the existing approval gate.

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
| `stableId` | UUID string | yes | Record `.id` | Must match `record.id`. Identity for version-checked upserts. |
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

Batch envelopes follow the same `{ "<recordTypePlural>": [...] }` pattern with `min(1).max(50)` bounds per record type.

---

## Stage 2 Version-Checked Pushes

The integration owner decided D6 and D7 on 2026-11-28 under Tina's delegation. The integration owner also decided the D6 addendum on 2026-11-28 under Tina's delegation, after the BE-04/BE-05 review. See the [Stage 2 decisions](../lanes/stage2-decisions-2026-11-28.md) and the [clinic settings contract](clinic-settings-sync-contract.md).

The existing `.strict()` v1 batch and item schemas remain the push request. No new request fields are accepted. Each batch contains 1–50 items. A malformed body, any violation of the strict batch or item schemas (including an ID mismatch), or any `updateSource` other than `"iphone"` returns HTTP 400 `{ "error": "invalid_body" }` for the whole batch before any items are processed. The server processes valid batches in request order.

- `baseSyncVersion` is the compare-and-set base. Use 0 to create a missing row and the last observed server version to edit an existing row. A legacy null base is treated as 0.
- The server ignores client `syncVersion`, `updatedByUserId` and `deletedAt`. It assigns the next version, records the authenticated actor and preserves server deletion state. A push against a tombstone conflicts with `backend_deleted`.
- Identical projected content at the current base returns `unchanged` without a version increment. Compare projected business fields independently of timestamps and sync metadata.
- A stale base conflicts, including legacy base 0 against an existing row. A legacy doctor-contact push compares the fields in its existing projection and preserves server-owned fields absent from that projection.

A successful batch response includes `{upserted, accepted[], conflicts[], rejected[]}`.

| Field | Meaning |
|---|---|
| `upserted` | Count of applied inserts and updates, retained for older clients. |
| `accepted` | Items with `stableId`, server `syncVersion` and `status` of `upserted` or `unchanged`. An empty array is valid. |
| `conflicts` | Items with `stableId`, bounded `code` (`sync_conflict` or `backend_deleted`), `serverSyncVersion`, `clientBaseSyncVersion` and `conflictingFields` (field names only). |
| `rejected` | Items with `stableId` and one of the reason codes below. |

- `duplicate_stable_id` rejects the second and later occurrences of the same `stableId` within the batch, regardless of the first item's outcome.
- `unknown_base_version` rejects a nonzero base for a missing row. The client must reconcile before retrying.

The presence of the `accepted` key signals version-checked push capability. If it is missing, the phone treats the server as legacy, retains queued edits and stops pushing device records. Device-record push stays off until IP-08. New clients surface per-item conflicts for resolution.

The record update and its audit event commit atomically. Audit events carry metadata only (action, stable ID, actor ID and role, source, timestamp and changed-field names). Conflict audit and responses carry redacted metadata and field names only. They never echo record values, contact details or patient data.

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

### Stage 2 Authority and Pull

Doctor contacts are clinic-wide and server-authoritative under D6. Web admins edit `name`, `practice`, `phone` and `email`. Viewers and phones read them. The legacy iPhone push schema stays email-required and continues to use `doctorDisplayName` and `emailTo`. The gated legacy endpoint applies the version checks above when enabled and surfaces per-item conflicts.

#### Authoritative contact schema and admin PUT body

Both objects are strict and reject unknown fields. The authoritative read shape is a flat object. Admin PUT takes the four editable fields directly in the body, with the UUID from the path.

| Field | Authoritative read | Admin PUT body |
|---|---|---|
| `id` | Required doctor contact UUID | — |
| `name` | Required trimmed string, 1–120 characters | Same |
| `practice` | Optional, nullable trimmed string, at most 120 characters | Same |
| `phone` | Optional, nullable trimmed string, at most 40 characters | Same |
| `email` | Optional, nullable trimmed string, at most 200 characters and a valid email address when present and non-null | Same |
| `syncVersion` | Required positive integer assigned by the server | — |
| `createdAt` | Required UTC ISO 8601 timestamp | — |
| `updatedAt` | Required UTC ISO 8601 timestamp | — |

PUT replaces the editable fields. Omission or null clears an optional field.

#### Admin create, update and delete

- Create with `PUT /v1/doctor-contacts/:id` and `If-Match: "0"` on a new UUID.
- Update with the same PUT and a quoted `If-Match` containing the last observed version.
- Remove with `DELETE /v1/doctor-contacts/:id` and the same version precondition. A successful delete writes a tombstone with `deletedAt`.
- A stale version returns 409. A successful write advances the server version and its audit records field names only. BE-08's audit superset adds `doctor_contact_web_create`, `doctor_contact_web_update` and `doctor_contact_web_delete`.

#### Contact feed and iPhone reconciliation

- `GET /v1/sync/doctor-contacts` without `since` returns an authoritative snapshot of live contacts in `doctorContacts`, paged at up to 200 with `nextCursor`. The snapshot omits tombstones. While `hasMore` is true, pass `nextCursor` as `cursor` to continue the same snapshot.
- `GET /v1/sync/doctor-contacts?since=<cursor>` returns changes in `doctorContacts` and tombstones in `tombstones`. Each tombstone carries only `stableId`, server `syncVersion` and `deletedAt`. Follow `hasMore` using `nextCursor` as `since` for the next delta page. Save the final `nextCursor` from either mode as the next incremental `since` checkpoint after applying the feed.
- A stale or invalid cursor returns HTTP 410 `{ "error": "cursor_reset" }`. The phone clears that cursor and starts a new snapshot.
- After applying every snapshot page, the phone removes server-sourced contacts missing from the snapshot. It holds missing contacts with unsent local edits for review. Phone-only contacts stay local until an admin creates them on the server.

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
| `phone` | Excluded from legacy push. Stage 2 exposes phone in the authoritative contact and admin edit. |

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
- Unknown fields must be rejected by the strict legacy push schema, including `name`, `practice`, `phone` and `email`.

### Gate Flag

`DOCTOR_CONTACT_SYNC_ENABLED=false`. Do not reuse CDL or lab flags.

### Sequencing

1. Contract (this document).
2. Backend Zod validation schema (no routes or tables).
3. Schema-only migration — a `doctor_contacts` table with only projected columns.
4. Disabled-by-default read route behind the gate flag.
5. Read-only web use: pre-fill `To:` and `CC:` email fields in web doctor report delivery; show `sendDailyReport` active/paused status.
6. Stage 2 admin writes use the server-authoritative PUT and DELETE contracts above.

---

## Cross-Cutting Rules (All Four Record Types)

- All routes must be disabled by default behind their respective gate flags.
- Routes must require the same approved auth posture as CDL sync/import routes.
- The first web UI per record type is read-only. Stage 2 enables version-checked admin doctor-contact edits on the web.
- Version-checked upsert keyed by `sync.stableId` (= `record.id`).
- Import commit and sync push write metadata-only audit events with the action, record ID, actor ID and role, source, timestamp and safe changed-field names. Audit excludes raw values, PHI and free text.
- Conflict responses must use field names, versions, timestamps, and source labels only. They must not include excluded fields, free text, or raw payload values.
- Dry-run summaries are count-only. They may report how many records were accepted, skipped, conflicted, or excluded, but must not echo raw record payloads.
- Production PHI use still requires the existing owner/business GO gates and production preflight evidence.
- Batch limits: `min(1).max(50)` per batch for all four record types (smaller than the `labWorkLog` limit of 100, reflecting the lower expected record counts).

## Acceptance Tests For The Next Slice

Projection and Stage 2 rollout tests should prove:

- `recordType` and `contractVersion: 1` are accepted for a synthetic row for each type.
- All valid enum values validate; unknown enum values fail.
- `sync.stableId` must match `record.id`; unknown fields must fail; routes must return `404` (disabled) until the type-specific gate is opened.
- Excluded fields (free-text, PHI fields) are rejected or stripped before validation.
- Email format validation rejects malformed addresses for DoctorContact.
- Dry-run summaries stay count-only.
- Audit fixtures contain changed-field names only.
- The existing CDL and lab sync paths are not affected.
