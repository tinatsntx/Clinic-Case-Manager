# Pending-Review Sync Contract

Generated: 2026-06-10

This contract defines the future mechanism for the iPhone to project its unresolved sync-conflict queue to the backend so the web app can list pending conflicts live and, later behind gates, request a resolution (use-iphone / use-web / leave-unresolved) that the iPhone applies on its next sync. It is documentation only: it does not add backend tables, web routes, iPhone sync behavior, SwiftData schema, or production gates.

## Problem Statement

The iPhone's conflict-review queue (`WebCDLSyncConflictReviewItem` items held in `WebCDLSyncStateStore.pendingItems`) is currently device-local. The backend records conflict events in the `iphone_sync_conflict` audit trail, but those are historical snapshots of when a conflict was detected — they do not reflect whether the conflict was subsequently resolved on the device, re-detected, or left unresolved. The web `Sync Review` page therefore shows only historical conflict events rather than the live queue. A web operator cannot tell what the iPhone is currently waiting on, and cannot initiate resolution from the web without the phone being present.

This contract closes that gap in a metadata-minimized, iPhone-authoritative way.

## Related Contracts And References

- `docs/web-sync/data-contract-v1.md`: stable CDL sync envelope, conflict detection, and bidirectional sync foundation
- `docs/in-house-lab-row-sync-contract.md`: pattern for disabled-by-default transport projections with explicit exclusion tables
- `Sources/Services/WebCDLSyncConflictResolutionService.swift`: the live source of `WebCDLSyncConflictReviewItem` and `WebCDLSyncConflictResolutionChoice` on iOS
- `sync-backend/src/types.ts`: `ConflictMetadata`, `SyncConflictResponse`, and existing `auditActions` enum
- `docs/vision-goal-loop-status.md` iOS Capability Parity Ladder item 2: defines the honest scope boundary — the web Sync Review page is read-only against historical audit events until this contract lands; web resolve actions require the pending-review projection described here

## Goals

- Let the iPhone project its live unresolved conflict queue to the backend using the smallest possible metadata footprint — field names and version numbers only, no record payloads.
- Let the web app list the live pending queue without duplicating PHI or raw case data on the backend.
- Later, behind a separate gate, let the web app post a resolution request that the iPhone reads on its next sync and executes locally.
- Keep the iPhone authoritative. The web does not write to case records directly through this contract; it only sends advisory commands.
- Follow the `EXECUTIVE_REPORT_API_ENABLED` gate precedent: everything is disabled by default and requires an explicit preflight/PHI check before any gate is opened.

## Current Boundary

The iPhone app is the source of truth for its own pending conflict queue. The backend currently has:

- Historical `iphone_sync_conflict` audit events with action, record ID, changed field names, and actor role, written when the push endpoint detects a stale-version conflict.
- No live table for unresolved pending items.
- No API endpoint for the iPhone to report pending items.
- No API endpoint for the web to read or write resolution requests.

The web `Sync Review` page at `GET /v1/audit/cdl-cases` shows historical conflict audit events only (newest first, limit 1..100). That endpoint is not extended by this contract.

## Projection Fields

Each projected pending-review item carries only the metadata needed to identify the case and understand the conflict — no record payload, no field values, no free-text notes, no photos, and no clinical data beyond the case stable ID.

| Projection field | Type | iPhone source | Notes |
|---|---|---|---|
| `stableId` | UUID string | `WebCDLSyncConflictReviewItem.stableId` | The only case identifier projected. Never include patient identifier, case key, or provider name. |
| `conflictingFields` | string array | `WebCDLSyncConflictReviewItem.fieldNamesChanged` | Field API names only (`["status","receivedFromCdlAt"]`). Do not include field values, old values, new values, or diff payloads. |
| `serverSyncVersion` | integer/null | `WebCDLSyncConflictReviewItem.serverSyncVersion` | The backend sync version at conflict detection time. |
| `clientBaseSyncVersion` | integer/null | `WebCDLSyncConflictReviewItem.localKnownSyncVersion` | The client's known version at the time of the conflicting push. |
| `reason` | string | `WebCDLSyncConflictReviewItem.rawReason` | The raw reason code string (for example `local_changes_pending`, `local_record_not_tracked`). Reason codes are safe enumerated labels defined in `WebCDLSyncConflictResolutionService.friendlyReason`. |
| `detectedAt` | ISO 8601 string/null | `WebCDLSyncConflictReviewItem.detectedAt` | Conflict detection timestamp derived from the change-ledger entry or last sync summary. |
| `deviceId` | string/null | `WebCDLSyncConnectionSettings.sourceDeviceId` | Pseudonymous device/client ID from the sender's connection settings. Not a secret; used to attribute queue projection to a device. |

### Explicitly Excluded Fields

These fields from the existing iOS pending-review item and related state are intentionally excluded from the projection:

| Field or data class | Reason |
|---|---|
| `caseDisplayLabel` (patient identifier + case type) | Contains patient identifier and clinical context. The web can derive a display label from the existing CDL case endpoint using `stableId`. |
| `availableActions` | Computed locally on the iPhone from state. The web determines available resolution options from the projection metadata and its own policy. |
| Full `CDLCaseRecord` payload | Record payloads contain patient identifier, clinical fields, notes references, and PHI-adjacent content. The web already has cases from the CDL sync pull endpoint. |
| Old and new field values | Raw values of conflicting fields can contain PHI. Field names are sufficient for the web to show a useful conflict description. |
| Free-text notes (`instructionNote`, `handoffNote`) | Free text can contain PHI. Excluded even as conflict field names; `notes` should not appear in `conflictingFields`. |
| Raw OCR, scan text, charting notes | Evidence fields can contain PHI. Same exclusion as the CDL sync contract and the lab row sync contract. |
| Photos and image payloads | Binary/image payload handling requires separate storage, auth, audit, retention, and BAA review. |
| `rawReason` (already mapped to `reason`) | The raw reason is the reason code; only the normalized code is projected. |
| iOS Keychain tokens, access tokens, refresh tokens | Must never leave the device. |
| Full `WebCDLSyncState` JSON | The entire local state store contains sidecar identifiers, ledger entries, and version maps that are not needed by the backend. |

## Transport Shape

The iPhone pushes pending items in a batched projection envelope. The backend stores a snapshot-per-device of the live queue (no per-field history).

```json
{
  "contractVersion": 1,
  "recordType": "pendingReviewProjection",
  "deviceId": "synthetic-device-id",
  "capturedAt": "2026-06-10T13:00:00.000Z",
  "items": [
    {
      "stableId": "00000000-0000-0000-0000-000000000000",
      "conflictingFields": ["status", "receivedFromCdlAt"],
      "serverSyncVersion": 4,
      "clientBaseSyncVersion": 3,
      "reason": "local_changes_pending",
      "detectedAt": "2026-06-10T12:45:00.000Z",
      "deviceId": "synthetic-device-id"
    }
  ]
}
```

The sample above uses synthetic values only. `stableId` values are UUIDs; they are safe for backend storage and do not constitute PHI by themselves. `conflictingFields` contains API field name strings only — never values.

### Resolution Request Shape

The web app posts an advisory resolution request for one pending item. The iPhone reads this on its next sync and executes the choice locally.

```json
{
  "contractVersion": 1,
  "recordType": "pendingReviewResolutionRequest",
  "stableId": "00000000-0000-0000-0000-000000000000",
  "choice": "use-iphone",
  "requestedAt": "2026-06-10T13:05:00.000Z",
  "requestedByUserId": "synthetic-user-id"
}
```

`choice` must be one of `use-iphone`, `use-web`, or `leave-unresolved`, matching the iPhone's `WebCDLSyncConflictResolutionChoice` enum values. The iPhone ignores requests for items that are no longer in its pending queue.

## State Model

```
[iPhone local] pending -> [iPhone local] resolved(use-iphone|use-web) -> [iPhone local] cleared

[Backend]
  no projection yet          <- iPhone has not pushed pending items
  pending-projection         <- iPhone pushed items, web can list them
  resolution-request-queued  <- web posted advisory choice, iPhone has not yet picked it up
  acknowledged               <- iPhone pushed an updated projection that no longer includes the item (item resolved or dropped)
```

Transitions:

1. iPhone pushes a `pendingReviewProjection` batch (can be empty to clear resolved items).
2. Backend stores or replaces the device-scoped snapshot atomically.
3. Web reads the snapshot at `GET /v1/sync/pending-review` (viewer and above).
4. Web operator posts a resolution request at `POST /v1/sync/pending-review/:stableId/resolution` (operator and above, behind gate).
5. iPhone fetches pending resolution requests at `GET /v1/sync/pending-review/resolution-requests` (operator and above) and executes each one locally using its existing `WebCDLSyncConflictResolutionService`.
6. iPhone pushes an updated `pendingReviewProjection` that no longer includes the resolved item. Backend marks prior resolution request acknowledged.

Key invariants:

- The iPhone is authoritative. A web resolution request is advisory; the iPhone can reject, defer, or override it.
- The backend never applies a resolution directly to CDL case records. Only the iPhone applies resolutions through its existing push/pull sync paths.
- A web resolution request that arrives after the iPhone has already resolved the item locally is silently acknowledged when the iPhone next pushes its updated projection.
- If the iPhone is offline, resolution requests queue on the backend until the device next syncs.

## Feature Flag

This contract is disabled by default. A dedicated flag controls the projection endpoint independently from the CDL sync endpoints, following the `EXECUTIVE_REPORT_API_ENABLED` precedent (see `docs/vision-goal-loop-status.md` 2026-06-10 Gated Executive Report API proof).

```text
PENDING_REVIEW_SYNC_ENABLED=false
PENDING_REVIEW_SYNC_MAX_BATCH=50
```

`PENDING_REVIEW_SYNC_ENABLED=false` causes all pending-review projection and resolution-request endpoints to return `404 not_found`. The web Sync Review page continues to show historical audit events from `GET /v1/audit/cdl-cases` regardless of this flag; that endpoint is not affected.

`PENDING_REVIEW_SYNC_MAX_BATCH` caps the number of items the iPhone may include in a single projection push. The default of `50` is below the CDL sync push batch default of `100` because pending-review items carry richer per-item metadata.

## Production Preflight And PHI-Gate Requirements

Before `PENDING_REVIEW_SYNC_ENABLED=true` can be set in any production environment:

- `web-sync-production-preflight.mjs` and `web-sync-phi-production-gate.mjs` must be updated to fail unless `PENDING_REVIEW_SYNC_ENABLED` is explicitly false, following the same pattern added for `EXECUTIVE_REPORT_API_ENABLED` and the lab import flags.
- Owner/business GO is required for the PHI-gate confirmation window.
- The same auth posture as CDL sync push is required for the projection push endpoint (operator or admin role, Microsoft Entra OIDC or approved token).
- The backend must prove that a PHI-adjacent value (patient identifier, case display label, field value) cannot appear in a stored projection item or in an audit event for a projection push.

## Idempotency

Duplicate projection pushes for the same device are idempotent: the backend replaces the device-scoped snapshot rather than appending items. An empty `items` array is valid and clears the stored projection for that device (indicating all conflicts were resolved).

Resolution-request posts are idempotent by `stableId`: posting the same `stableId` + `choice` pair multiple times before the iPhone acknowledges results in one queued request. Posting a different `choice` for the same `stableId` before acknowledgement replaces the previous request.

## Audit Actions

Two new audit action names are proposed for `sync-backend/src/types.ts`:

| Action | When recorded | Payload |
|---|---|---|
| `iphone_pending_review_push` | When the iPhone pushes a projection batch | `deviceId`, `itemCount` (integer), actor role, timestamp. No stableIds, field names, or reason codes in the audit event. |
| `web_resolution_request` | When the web posts an advisory resolution request | `stableId`, `choice` (one of `use-iphone`, `use-web`, `leave-unresolved`), actor role, timestamp. No field names, field values, or patient identifiers. |

`iphone_pending_review_push` records item count only, not item identifiers, to keep the audit log free of case-linkable metadata. Conflict stableIds are stored in the device-scoped projection table, which has its own row-level access control. `web_resolution_request` records the stable ID (safe for audit as an internal row identity) and the advisory choice, but not the case record or field values.

## Sequencing Plan

The implementation follows a strictly staged ladder so each step is independently reviewable and deployable:

| Step | Scope | Depends on | Gate |
|---|---|---|---|
| 1 | This contract document | Nothing | None — documentation only |
| 2 | Backend validation + types slice | Step 1 | `PENDING_REVIEW_SYNC_ENABLED=false` default; new `iphone_pending_review_push` and `web_resolution_request` audit action types; shared TypeScript projection item type and validation matching this contract; no routes or tables yet |
| 3 | Schema-only migration | Step 2 | `pending_review_projections` table (device_id, captured_at, item_count, raw_items JSONB); `pending_review_resolution_requests` table (stable_id, choice, requested_at, requested_by_user_id, acknowledged_at); production preflight/PHI-gate updated to require the flag false; no routes enabled |
| 4 | Gated iOS projection push | Steps 2–3 | iPhone pushes `pendingReviewProjection` batches behind `PENDING_REVIEW_SYNC_ENABLED` check; disabled by default; physical-device synthetic proof before any real-data pilot |
| 5 | Read-only web list upgrade | Steps 3–4 | `GET /v1/sync/pending-review` returns the stored device-scoped projection; web Sync Review page upgrades from historical-only to historical + live queue; viewer-gated; still no resolve actions |
| 6 | Gated resolution commands | Steps 4–5 | `POST /v1/sync/pending-review/:stableId/resolution` and `GET /v1/sync/pending-review/resolution-requests`; operator-gated; owner/business GO required before enabling in production |

Steps 2 through 6 each require a reviewed and separately-approved slice. No single commit may enable routes and storage together unless the implementation plan explicitly covers both.

## Validation Rules

When the projection endpoint is enabled, the backend must:

- Reject any projection item where `stableId` is not a valid UUID string.
- Reject any projection item where `conflictingFields` contains values that look like field values rather than field names (length-bounded, pattern-safe names only; reject values that contain spaces unless they are known field name patterns, reject values that exceed a safe character limit).
- Reject any projection batch that exceeds `PENDING_REVIEW_SYNC_MAX_BATCH` items.
- Reject unknown `reason` codes that are not recognized safe enumerated strings, or cap them at a safe length and strip non-ASCII.
- Reject any batch that includes projection items with `stableId` values that do not correspond to existing CDL case records owned by the authenticated actor's account scope. (The backend must not store phantom projections for unrecognized cases.)
- Reject resolution requests where `choice` is not one of `use-iphone`, `use-web`, or `leave-unresolved`.
- Reject resolution requests for `stableId` values that do not have a corresponding projection item for the same device/account scope.

Dry-run summaries must be count-only: accepted item count, rejected item count, and rejection reason code only. They must not echo raw projection JSON or field name lists.

## Acceptance Tests For The Next Slice (Step 2)

The step 2 backend validation and types slice should add shared types and validation without enabling routes, storage, or gates. Tests should prove:

- `recordType: "pendingReviewProjection"` and `contractVersion: 1` are accepted for a synthetic batch.
- A batch with zero items is valid (cleared queue signal).
- A batch exceeding `PENDING_REVIEW_SYNC_MAX_BATCH` items is rejected.
- A projection item with a non-UUID `stableId` is rejected.
- A projection item with a field value in `conflictingFields` (for example `"SYNTHETIC, S0000"`) is rejected.
- All known reason codes from `WebCDLSyncConflictResolutionService.friendlyReason` validate; unknown reason codes are rejected or capped/stripped.
- Resolution requests with valid `choice` values are accepted; unknown choices are rejected.
- Both new audit action types are accepted by the existing `auditActions` validator.
- Pending-review projection routes return `404 not_found` while `PENDING_REVIEW_SYNC_ENABLED=false` (the default).
- No audit event for a projection push contains a patient identifier, case display label, or raw field value.

## Safety Summary

| Risk | Mitigation |
|---|---|
| Patient identifiers leaking into the backend pending-review table | `caseDisplayLabel` and `patientIdentifier` are explicitly excluded from the projection. The backend validates that `conflictingFields` contains field names only. |
| Field values entering audit logs | Audit events record item count only for projection pushes, and stableId + choice only for resolution requests. |
| Web app writing directly to case records through resolution requests | The web only posts advisory resolution requests. The iPhone is the only actor that applies resolutions through its existing push/pull sync paths. |
| Phantom projections for non-existent cases | The backend rejects projection items whose `stableId` values do not correspond to existing account-scoped CDL case records. |
| Resolution requests for already-resolved items | The iPhone ignores resolution requests for items no longer in its pending queue; the backend acknowledges them when the device next pushes an updated projection. |
| Enabling routes in production without owner approval | `PENDING_REVIEW_SYNC_ENABLED=false` is the default; production preflight and PHI-gate scripts must fail unless the flag is explicitly false, following the `EXECUTIVE_REPORT_API_ENABLED` pattern. |
