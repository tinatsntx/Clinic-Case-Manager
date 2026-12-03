# Sync Data Contract v1

This document proposes a versioned sync contract for future backend and web app work. It starts with `CDLCaseLog` because CDL case records drive the most time-sensitive clinic/lab workflow.

This contract does not require immediate SwiftData schema changes. Contract-only fields such as `deletedAt`, `syncVersion`, `lastSyncedAt`, and conflict metadata can live in DTOs, API records, or a future sidecar sync table until a tested migration is approved.

## iPhone write containment

On enabled phone writes, the API can require `X-CCM-Client-Build` as a single positive decimal build number and can freeze writes by authenticated actor ID. The build header is a compatibility signal. Authentication and authorization are still required.

| Phone write route | Whole-request refusal |
| --- | --- |
| `POST /v1/sync/cdl-cases/push` | 503 `client_build_unsupported` or `account_writes_frozen` |
| `POST /v1/sync/patients/push`, `/v1/sync/task-items/push`, `/v1/sync/operational-assets/push` | 404 `not_found` when device-push advertisement is off. When enabled, 503 `client_build_unsupported` or `account_writes_frozen`. |
| `PUT /v1/sync/iphone-dashboard` | 503 `client_build_unsupported` or `account_writes_frozen` |
| `POST /v1/sync/pending-reviews/push`, `/v1/sync/pending-reviews/resolution-requests/acknowledge` | 503 `client_build_unsupported` or `account_writes_frozen` |
| `POST /v1/imports/iphone-backup/sessions/:id/dry-run-upload`, `/v1/imports/iphone-backup/sessions/:id/commit-upload` | 503 `client_build_unsupported` or `account_writes_frozen`. Any active freeze holds both legacy upload routes. |

Each refusal returns a JSON object with the stable string in `error` before store access. On active routes the build floor is checked before the freeze. Upload containment runs before a session is read or claimed. The session service also checks the code-verified session owner's actor ID before it can submit a dry run or claim the session. Reads, pulls and web desk writes are outside these iPhone-specific controls. The resolution command list continues to return the single top-level key `resolutionRequests`. See the [support runbook](support-diagnosis-runbook.md#iphone-write-containment) for settings and installed-client behavior.

## HTTP response transport

Successful JSON and text responses on the active and archived case lists, legacy case sync list, device case pull, clinic settings summary, and executive report may use Brotli or gzip when requested with `Accept-Encoding`. Clients decode using `Content-Encoding` and receive the same response schema. Negotiable responses include `Vary: Accept-Encoding` even when the response uses identity encoding. Responses with a strong `ETag`, partial responses, and responses marked `no-transform` retain their original encoding. This compression negotiation does not apply to CaseProof routes.

`HEAD`, 204 and 304 responses have no body. See the [clinic settings contract](clinic-settings-sync-contract.md#reads-and-writes) for single-section conditional reads.

## Goals

- Preserve the iPhone app as local-first and offline-capable.
- Use stable UUIDs that already exist in SwiftData.
- Make backend records versioned and auditable before two-way editing.
- Keep bidirectional behavior behind explicit backend and iPhone client gates until the full offline/conflict workflow is proven.
- Avoid Google Sheets as the authoritative production database for PHI.

## Authenticated Identity

`GET /v1/me` returns the authenticated actor's `id`, `role`, `authMode` and `email` when available. An OIDC response may also contain `displayName`, taken from the verified `name` claim by default. Set `OIDC_DISPLAY_NAME_CLAIM` to select a different staff name claim. The server trims the name and omits it when it is absent, empty, longer than 120 characters or contains control characters. Token and development authentication omit `displayName`, and so does the CaseProof synthetic tester host, whose client accepts an exact identity key set.

Clinic `/v1/me` may also return `linkedDoctor: { doctorContactId, name }` when an active link resolves to a doctor contact that has not been deleted. Clients can treat the field as optional. The CaseProof synthetic tester host keeps its exact response key set.

## Staff Links

Migration 052 adds `clinic_staff_links`. A login key is the opaque actor `id` from `/v1/me`, scoped by auth mode and, for OIDC, the configured issuer. Each row has an optional doctor contact reference, an active flag, a version (starting at 1), and update time and actor fields. An unlinked login keeps its existing access. An explicitly inactive link returns HTTP 403 with `staff_link_inactive` on the next authenticated request, including sync pull and push. If the link lookup fails, authentication returns HTTP 503 with `database_unavailable`. Health and readiness remain public.

`GET /v1/staff-links` lists links in the signed-in admin's auth scope as `{ staffLinks: [...] }`. `PUT /v1/staff-links/:loginKey` accepts exactly `{ doctorContactId, active }`: a doctor-contact UUID or `null`, and a boolean. URL-encode the actor ID as the login key. Links expose `loginKey`, `doctorContactId`, `active`, `version`, `updatedAt`, and `updatedBy`.

| Result | HTTP | Error or response |
| --- | --- | --- |
| List | 200 | Staff links in the current auth scope |
| Create with `If-Match: "0"` | 201 | Link and version ETag |
| Update with the current quoted version | 200 | Link and version ETag |
| Missing or invalid precondition | 428 or 400 | `precondition_required` or `invalid_if_match` |
| Invalid login key, body or unknown contact | 400 | `invalid_params`, `invalid_body` or `invalid_doctor_contact` |
| Version mismatch | 409 | `version_conflict` with `currentVersion` (0 for an absent link) |
| Writes paused | 503 | `writes_paused` |
| Non-admin | 403 | `insufficient_role` |
| Self-deactivation, an admin concurrently deactivated by another request, or deactivation of the token or default development login | 409 | `self_deactivation`, `last_active_admin` or `protected_login` |

Roles come from verified authentication. A staff-link writer must still be an active admin when the serialized mutation runs. This leaves the acting admin able to sign in after any permitted mutation, even when the admin has no link. The configured token login and the default development login can be linked. Every successful mutation records its audit event in the same transaction and lists only changed field names in audit details.

All staff can view all cases. Operators and admins can edit, receive and send to rework. Viewers have read access. The doctor link selects the default “My cases” filter. Coverage grants are deferred.

## API Envelope

```json
{
  "contractVersion": 1,
  "recordType": "cdlCaseLog",
  "record": {},
  "sync": {
    "stableId": "00000000-0000-0000-0000-000000000000",
    "syncVersion": 1,
    "createdAt": "2026-05-26T00:00:00Z",
    "updatedAt": "2026-05-26T00:00:00Z",
    "deletedAt": null,
    "lastSyncedAt": null,
    "updateSource": "iphone",
    "sourceDeviceId": "synthetic-device-id",
    "baseSyncVersion": 0,
    "conflict": null
  }
}
```

The sample above uses synthetic values only.

## Sync Metadata

| API field | Type | Required | SwiftData source | Notes |
| --- | --- | --- | --- | --- |
| `stableId` | UUID string | Yes | `CDLCaseLog.id` | Existing unique UUID should be the primary sync identity. |
| `contractVersion` | integer | Yes | DTO constant | Starts at `1`; increment for breaking contract changes. |
| `recordType` | string | Yes | DTO constant | Use `cdlCaseLog` for CDL case records. |
| `syncVersion` | integer | Yes | Future sync metadata | Monotonic backend version. Do not require SwiftData schema changes in PR 1. |
| `baseSyncVersion` | integer/null | Yes for writes | Future sync metadata | Version the client edited from. Used for conflict detection. |
| `createdAt` | ISO 8601 string | Yes | `CDLCaseLog.createdAt` | Keep original record creation timestamp. |
| `updatedAt` | ISO 8601 string | Yes | `CDLCaseLog.updatedAt` | Must be updated on local edits before export/sync. |
| `deletedAt` | ISO 8601 string/null | No | Future sync metadata | Soft delete marker. Do not hard-delete during sync pilots. |
| `lastSyncedAt` | ISO 8601 string/null | No | Future sync metadata | Local client-side observation, not authoritative clinical data. |
| `updateSource` | enum | Yes | DTO value | Suggested values: `iphone`, `web`, `backend-import`, `admin-repair`, `backup-restore`. |
| `sourceDeviceId` | string/null | No | Future sync client metadata | Pseudonymous device/client ID, not a user secret. |
| `updatedByUserId` | string/null | No | Future auth/audit metadata | Required before web editing. |
| `conflict` | object/null | No | Future sync metadata | Populated when backend detects divergent edits. |

## `CDLCaseLog` Field Mapping

| SwiftData field | JSON/API field | Type | PHI/PII sensitivity | Notes |
| --- | --- | --- | --- | --- |
| `id` | `id` | UUID string | Low by itself | Same value as sync `stableId`. |
| `date` | `caseDate` | ISO 8601 string | Operational | Existing primary case date. |
| `direction` | `direction` | string enum | Operational | Preserve current values such as `Outgoing` and `Incoming`; normalize only in DTO tests first. |
| `status` | `status` | string enum | Operational | Preserve current values such as `intake`, `at-CDL`, `completed`, and `rework`. |
| `provider` | `providerName` | string | Possible PHI context | Doctor/provider display name. |
| `patientId` | `patientIdentifier` | string | PHI/PII | Existing expected format is `LAST, I####`; use synthetic data in tests. |
| `caseType` | `caseType` | string | Operational/clinical | Preserve parser and report expectations. |
| `priority` | `priority` | string | Operational | Preserve existing priority values. |
| `sentToCdlAt` | `sentToCdlAt` | ISO 8601 string/null | Operational | Used for outstanding/late workflows. |
| `receivedFromCdlAt` | `receivedFromCdlAt` | ISO 8601 string/null | Operational | Used by receive and reports. |
| `completedAt` | `completedAt` | ISO 8601 string/null | Operational | Used for closed/completed workflows. |
| `notes` | `notes` | string/null | PHI risk | Free text. Redact from logs. Consider excluding from read-only MVP until policy is approved. |
| `caseKey` | `caseKey` | string | PHI risk | Derived local key. Treat as non-authoritative and avoid using for sync identity. |
| `label` | `label` | string/null | PHI/PII | Patient label/display value. |
| `digitalCase` | `digitalCase` | boolean/null | Operational | Existing optional flag. |
| `deliveryMode` | `deliveryMode` | string/null | Operational | Used for walkover logic. |
| `labName` | `labName` | string/null | Operational | Defaults to `CDL` through model helper. |
| `docCaseId` | `doctorCaseId` | string/null | Operational/possible PHI context | Case number/reference from paperwork. |
| `product` | `product` | string/null | Clinical/operational | Used by reports and quality checks. |
| `tooth` | `tooth` | string/null | Clinical | Dental detail. |
| `shade` | `shade` | string/null | Clinical | Dental detail. |
| `shipDate` | `shipDate` | ISO 8601 string/null | Operational | Paperwork/shipping date. |
| `estimatedArrivalAtCdl` | `estimatedArrivalAtCdl` | ISO 8601 string/null | Operational | Estimated arrival. |
| `requestedReturnDate` | `requestedReturnDate` | ISO 8601 string/null | Operational | Used for due/overdue logic. |
| `nextWalkoverDate` | `nextWalkoverDate` | ISO 8601 string/null | Operational | Used for queued walkover state. |
| `rxInstructionsRaw` | `rxInstructionsRaw` | string/null | PHI risk | Raw OCR/evidence. Exclude from web MVP unless strictly needed and approved. |
| `chartingNotesRaw` | `chartingNotesRaw` | string/null | PHI risk | Raw OCR/evidence. Exclude from web MVP unless strictly needed and approved. |
| `needsReview` | `needsReview` | boolean | Operational | Quality/import review flag. |
| `attachments` | `attachments` | string array/null | PHI risk | Store only file references in v1, not binary payloads. Access must be authorized and audited. |
| `handoffBatchCode` | `handoffBatchCode` | string/null | Operational | Walkover proof field. |
| `handoffDeliveredAt` | `handoffDeliveredAt` | ISO 8601 string/null | Operational | Walkover proof field. |
| `handoffDeliveredTo` | `handoffDeliveredTo` | string/null | Possible PII | Recipient/person field. |
| `handoffBoxCount` | `handoffBoxCount` | integer/null | Operational | Walkover proof field. |
| `handoffNote` | `handoffNote` | string/null | PHI risk | Free text. Redact from logs. |
| `handoffProofAttachments` | `handoffProofAttachments` | string array/null | PHI risk | Store only file references in v1. |
| `photoRecords` | Not synced | string array/null | PHI risk | iPhone-only JSON records for receive/send photos in `attachments`: filename, `received`/`outgoing` kind, recorded time, and doctor-report sent/skipped times. Never sent to the backend, web, or Sheets. |
| `createdAt` | `createdAt` | ISO 8601 string | Operational | Existing model timestamp. |
| `updatedAt` | `updatedAt` | ISO 8601 string | Operational | Existing model timestamp. |

## Current Synced CDL Field Set

The first field-parity expansion syncs these safe scalar `CDLCaseLog` fields end-to-end across iPhone DTOs, backend storage/API records, backup import, and the web detail/create/edit UI:

- `digitalCase`
- `deliveryMode`
- `shipDate`
- `estimatedArrivalAtCdl`
- `nextWalkoverDate`

These now join the existing synced CDL fields: stable ID, case date, direction, status, provider name, patient identifier, case type, priority, lab name, doctor case ID, product, tooth, shade, requested return date, sent/received/completed dates, and `needsReview`.

The API still excludes or leaves iPhone-only: `label`, free-text `notes`, raw OCR/charting fields, attachments/images, case photo records, handoff notes/proof attachments, report/PDF payloads, AI prompts/responses, Google Sheets state, audit log records, and unrelated app entities. Adding those requires separate PHI, logging, audit, and UI review.

## Sync Status And Activity Visibility

The iPhone now derives per-case sync status from existing sidecar state only; no SwiftData columns are required. The status service reads the backend/account-scoped `WebCDLSyncStateStore`, per-case server sync version/timestamp dictionaries, payload-free change ledger, retry metadata, and pending review items. It classifies rows as:

- `notTracked`: no sidecar ledger or server version exists yet.
- `synced`: the case has a known backend sync version and no pending local/review state.
- `pendingUpload`: a local upsert or archive is waiting to upload.
- `waitingRetry`: a pending local change has a retriable failure and a future retry time.
- `conflict`: local/web changes require review.
- `rejected`: a non-retryable upload rejection requires review.
- `webUpdatePending`: a pulled web change is waiting for local review/apply.
- `unknown`: safe fallback when state cannot be classified.

The iPhone detail/list UI shows labels, version/timing, pending operation, and retry/review status only. It does not add schema fields, change sync mutation behavior, display raw backend payloads, or store tokens/PHI in status records.

The web case detail uses the existing metadata-only audit endpoint for the `Sync / Activity` timeline. It shows sync version, last updated time, archive status, safe source labels, safe action labels, actor role, timestamp, and safe changed-field names only. It does not display raw old/new values, patient identifiers beyond the already visible case detail context, raw payload JSON, tokens, or account-specific identifiers.

## Suggested Read-Only MVP Shape

For the first Chrome dashboard, prefer a reduced projection:

```json
{
  "id": "00000000-0000-0000-0000-000000000000",
  "caseDate": "2026-05-26T00:00:00Z",
  "direction": "Outgoing",
  "status": "at-CDL",
  "providerName": "Synthetic Provider",
  "patientIdentifier": "SYNTHETIC, S0000",
  "caseType": "Crown",
  "priority": "routine",
  "labName": "CDL",
  "doctorCaseId": "SYN-CASE-001",
  "digitalCase": true,
  "deliveryMode": "walk-over",
  "product": "Synthetic Product",
  "tooth": "12",
  "shade": "A1",
  "shipDate": "2026-05-26T14:00:00Z",
  "estimatedArrivalAtCdl": "2026-05-26T18:00:00Z",
  "requestedReturnDate": "2026-05-30T00:00:00Z",
  "nextWalkoverDate": "2026-05-27T14:00:00Z",
  "sentToCdlAt": "2026-05-26T00:00:00Z",
  "receivedFromCdlAt": null,
  "completedAt": null,
  "needsReview": false,
  "createdAt": "2026-05-26T00:00:00Z",
  "updatedAt": "2026-05-26T00:00:00Z"
}
```

Exclude free-text notes, raw OCR fields, and attachment payloads from the first read-only dashboard unless the owner explicitly approves the PHI handling, access controls, and audit requirements.

## Bidirectional CDL Case Sync API Foundation

The backend now has a disabled-by-default CDL case sync API foundation for the iPhone client. This is not live iPhone sync by itself. The iPhone app has a paused-by-default client, connection-control screen, Microsoft Entra device-code sign-in, pulled insert/update apply path, isolated two-way workflow wrapper, and manual Settings preview/sync action wiring. It still needs explicit iPhone/backend sync target approval, the backend `IPHONE_BIDIRECTIONAL_SYNC_ENABLED=true` gate, retry logic, conflict UI, full physical-device proof, and production signoff before any phone can routinely stay automatically up to date with the web backend.

Feature flags:

```text
IPHONE_BIDIRECTIONAL_SYNC_ENABLED=false
IPHONE_BIDIRECTIONAL_SYNC_MAX_BATCH=100
IPHONE_BIDIRECTIONAL_SYNC_MAX_BYTES=1048576
```

The iPhone client is available in the normal build, but sync is paused by default on the device and still requires saved/refreshable authentication, backend `/v1/me` verification, explicit sync target approval for that iPhone/backend pair, and the backend `IPHONE_BIDIRECTIONAL_SYNC_ENABLED=true` gate before `Sync Now` or automatic network sync can succeed.

Endpoints:

```text
POST /v1/sync/cdl-cases/pull
POST /v1/sync/cdl-cases/push
```

`pull` is viewer-readable and returns changed active case projections plus tombstones after an opaque cursor. In PostgreSQL, feed order is ascending by transaction ID (`sync_xid`, with legacy nulls treated as xid 0), then by `stableId`. The snapshot fence withholds positions at or above the oldest active transaction ID so a late commit can still appear on a later pull. Pagination respects the configured maximum batch size.

Migration 048 installs the case UPDATE trigger without restamping existing rows. A later mass UPDATE restamps every row it touches, including no-op assignments. Once that transaction commits and clears the snapshot fence, incremental pulls replay the affected rows in stable ID order within that xid. An UPDATE of the whole table therefore makes phones with earlier cursors re-pull every case and tombstone.

`push` accepts partial batches of `upsert` and `archive` operations. Operators and admins can submit upserts. Only admins can submit an archive that applies, and an operator's archive item returns `insufficient_role`. The backend applies changes through the existing case service and compare-and-swap version checks. Accepted iPhone upserts receive a backend-issued update time and a PostgreSQL transaction ID for feed ordering. The client edit time is used only for conflict reasoning. An `upsert` ignores the submitted `sync.deletedAt` and returns a conflict for an already archived case (see [Archive And Unarchive Authorization](#archive-and-unarchive-authorization)).

The sync API intentionally excludes attachments, images, raw OCR, free-text notes, and full backup payloads. Audit events for `iphone_sync_pull`, `iphone_sync_push`, `iphone_sync_conflict`, and `iphone_sync_archive` store counts, action metadata, record IDs, and changed field names only. Each accepted phone `archive` writes exactly one `iphone_sync_archive` history entry for the case, atomically with the archive itself.

This foundation is safe to deploy disabled in PHI production, but it is not enough to start automated iPhone sync. Before enabling it for a real phone pilot, the team still needs follow-up iOS PRs for offline retry rules, conflict UX, physical-device no-network-when-disabled proof, backup/restore rehearsal, and owner signoff.

### Cursor Recovery And Restore

The current API emits v3 cursors and accepts legacy v1 and v2 cursors. An untargeted pull replays a known legacy cursor from the beginning of the xid feed and upgrades it to v3. Clients treat all cursors as opaque and preserve them as issued. The sync coordinator advances the saved cursor only from a verified pull. Today, iPhone conflict resolution can save a push high-water cursor after accepting Use iPhone Version for the final pending conflict. This can skip unrelated feed changes. IP-02 must remove that advance and save a cursor only after a verified, safely applied untargeted pull.

**BE-11 server validation and BE-12 restore operations are implemented. IP-02 client recovery is specified here.** Successful pull and push responses add an opaque string field `feedEpoch`. Clients decode it as optional because older servers omit it. A missing epoch leaves the last known epoch intact. On a changed epoch, the phone marks rebaseline pending and starts a full pull before resuming incremental sync or queued pushes. The cursor stays at v3 because `cursorSchema` is `.strict()` and existing v3 servers reject both a new version and extra keys inside v3. The epoch belongs in the response body. On first seeing an epoch with a saved cursor and no stored epoch, the phone treats it as an epoch change and does a full pull. With neither a stored epoch nor a saved cursor, the phone establishes its baseline with an untargeted full pull. It can continue one already in progress. It marks the epoch confirmed only after all pages for that epoch are safely applied.

Before building any push, including Use iPhone Version, IP-02 pulls from the target backend and checks its epoch. A changed or first-seen epoch requiring recovery holds all pushes until the full pull and reconciliation are complete. IP-02 sends its confirmed epoch as the top-level `baseFeedEpoch` field when that backend advertises an epoch in the pre-push pull. On an epoch-aware backend, a mismatched `baseFeedEpoch` or a missing `baseFeedEpoch` after a restore rebaseline returns HTTP 410 `cursor_reset` with the current `feedEpoch` before applying any push items. The server checks the epoch before starting the batch and again in each item's transaction. Each item and its audit row commit together. The item holds a `ROW EXCLUSIVE` lock on `cdl_cases` from before its epoch check through commit. The rebaseline publisher takes `SHARE ROW EXCLUSIVE` on `cdl_cases` before publishing, so an epoch change can occur between items. If it occurs before the first item, the server returns HTTP 410 as above.

If the epoch changes between items, the server returns HTTP 200 with the completed outcomes, the new `feedEpoch`, and `nextCursor: null`. Earlier writes remain committed. The additive `unprocessed` array lists each remaining item in request order as `{ stableId, operation, reason: "feed_epoch_changed" }`. The server uses `null` for a missing or invalid `stableId` or a non-string `operation`. These items are excluded from `accepted`, `conflicts`, and `rejected`, and generate no case writes or item audit rows. Successful batches that process every item return `unprocessed: []`.

Both client versions ignore the additional response field and leave items pending when they have no accepted, conflict, or rejected outcome. IP-02 saves the completed outcomes, detects the changed `feedEpoch`, and starts a full pull. After the full pull, it retries pending items once they are reconciled and eligible to push. [IP-02 `WebCDLSyncClient.swift:174–182`](https://github.com/tinatsntx/Clinic-Case-Manager/blob/a9a19a57224baf4b80d275528375b8dee0f47ceb/Sources/Services/WebCDLSyncClient.swift#L174-L182), [IP-02 `WebCDLSyncCoordinator.swift:431–462`](https://github.com/tinatsntx/Clinic-Case-Manager/blob/a9a19a57224baf4b80d275528375b8dee0f47ceb/Sources/Services/WebCDLSyncCoordinator.swift#L431-L462), [IP-02 `WebCDLSyncFeed.swift:24–30`](https://github.com/tinatsntx/Clinic-Case-Manager/blob/a9a19a57224baf4b80d275528375b8dee0f47ceb/Sources/Services/WebCDLSyncFeed.swift#L24-L30), [pre-IP-02 `WebCDLSyncModels.swift:182–188`](https://github.com/tinatsntx/Clinic-Case-Manager/blob/986cac064c4900ed8f0a3890222571f33d5e1425/Sources/Services/WebCDLSyncModels.swift#L182-L188), [pre-IP-02 `WebCDLSyncCoordinator.swift:423–454`](https://github.com/tinatsntx/Clinic-Case-Manager/blob/986cac064c4900ed8f0a3890222571f33d5e1425/Sources/Services/WebCDLSyncCoordinator.swift#L423-L454).

Epoch validation protects reverted timelines even after the xid counter passes a stale cursor. Older backends omit the epoch, and IP-02 omits `baseFeedEpoch` for them. If a backend rolls back between pull and push and rejects the extra field, the phone keeps pending changes and restarts from a pull before building another push.

A future xid at or above the server snapshot's xmax will return HTTP 410 `cursor_reset` on pull or when validating a push's base cursor, before applying push items. A phone that receives 410 `cursor_reset` or HTTP 400 `invalid_cursor` or `unknown_cursor` clears the saved cursor for that backend and account and starts one full pull without `sinceCursor` or a stable-ID filter. It keeps pending items and follows the full pull's `hasMore` and `nextCursor` under the normal page and safe-apply limits. A second reset in the same recovery attempt stops with a bounded error. A push that received a reset waits for reconciliation before retry.

The BE-12 rebaseline command restamps all case rows, including tombstones, and publishes a new epoch atomically while writes are paused. The phone reestablishes its confirmed server baseline from the full feed, even when restored record versions are lower. Cases absent from the restored feed and cases with pending local changes stay available for review. Absence alone never deletes a local case or authorizes an automatic re-send. Pending items survive until reconciled, and incremental sync resumes only after the full pull and safe apply are complete.

Pause writes, restore and migrate the database, run the rebaseline command, verify feed status, then reopen writes in the order described in the [restore drill](database-backup-restore-drill.md#case-sync-after-restore).

`GET /v1/sync/cdl-cases/feed-status` requires an admin and returns `Cache-Control: private, no-store`. It is available with phone sync disabled. The response includes `feedEpoch`, `generation` as a decimal string, `hasFutureRows`, and `counts` containing `activeRows`, `tombstoneRows`, and `futureRows`. Counts are capped independently at 1,000,000. Future rows can be active or archived. Their stored xid is at or above the database snapshot's xmax. Viewer and operator requests receive HTTP 403. An unavailable feed status returns HTTP 503 `sync_feed_status_unavailable`.

Install and verify IP-02 on every connected clinic iPhone before any restore. The restore drill also requires IP-09 on every connected phone. After a restore rebaseline, the server rejects every push that omits `baseFeedEpoch`, even an empty push. Pre-IP-02 builds treat this 410 as retryable and require the IP-02 upgrade to resume sync. Pending changes remain queued, and retries continue with backoff until the phone upgrades. [Restore gate](database-backup-restore-drill.md), [pre-IP-02 `WebCDLSyncClient.swift:424–440`](https://github.com/tinatsntx/Clinic-Case-Manager/blob/986cac064c4900ed8f0a3890222571f33d5e1425/Sources/Services/WebCDLSyncClient.swift#L424-L440), [pre-IP-02 `WebCDLSyncChangeLedger.swift:617–640`](https://github.com/tinatsntx/Clinic-Case-Manager/blob/986cac064c4900ed8f0a3890222571f33d5e1425/Sources/Services/WebCDLSyncChangeLedger.swift#L617-L640).

The `cdl_sync_epochless_push_rejections_total` counter increments once per epoch-less push blocked in whole or in part. It is in memory per backend process on each instance and resets on process restart or deploy. Read the counter on every instance using the admin-only `GET /v1/sync/cdl-cases/metrics` endpoint and re-record it after any restart or deploy. The counter records no device IDs, case data or request bodies.

Release `7ce4d0bd` accepts only v1 and returns 400 `invalid_cursor` for v3. Rolling back to that release requires IP-02 on every clinic phone. Phones that pull during rollback receive v1 when the feed has a position to return, and the candidate replays that position on roll-forward. Install migration 048 before the first promotion so a phone holding its v3 cursor across the rollback window receives edits after roll-forward. Its `BEFORE UPDATE` trigger stamps every updated case with the writing transaction's `sync_xid`, including edits made by the rollback API. A later known-good target that emits v3 and stamps updates avoids both rollback-specific issues. Keeping the cursor at v3 preserves those targets.

## Paused-By-Default iPhone Sync Client

The iPhone app now has a paused-by-default client for this contract:

- `WebCDLSyncFeature.isEnabled=true` makes the Web Sync screen and client available in normal builds.
- `WebCDLSyncClient` prepares authenticated JSON `POST` requests for `/v1/sync/cdl-cases/pull` and `/v1/sync/cdl-cases/push`.
- The client only accepts approved HTTPS backend configuration for `https://api.cliniccasemanager.app` outside explicit test injection, trims trailing slashes, rejects redirects, and does not persist or log bearer tokens.
- `WebCDLSyncStateStore` stores local sync cursor, last successful sync time, summary counts, count-only pending reason totals, payload-free pending items, per-case backend sync versions, per-case last-synced timestamps, per-case sync projection fingerprints, per-case iPhone-only field fingerprints, and a payload-free change ledger under a backend/account-scoped key. The change ledger tracks stable UUID, dirty time, last known local update time, last known backend sync version, pending operation, last attempt time, safe error reason, and conflict/rejection state only. Pending items contain only stable UUIDs, operation, reason, sync-version numbers, and safe changed field names so the Settings conflict review screen can find local rows without storing notes, OCR, attachments, hidden backend data, tokens, or raw payload values. The key preserves distinct backend/account identifiers without normalizing account IDs together. It does not store tokens or case payload values in the summary.
- `WebCDLSyncConnectionSettings` backs the Settings -> Web Sync screen. It validates the approved API origin, stores Microsoft Entra access/refresh sessions in Keychain, verifies Entra sessions through backend `/v1/me`, persists the backend-verified actor ID as the local account scope plus the pause flag and complete-snapshot target approval flag, preserves the manual session-token field as an advanced fallback, refreshes Entra access before manual/automatic sync when possible, resets target approval when the saved backend/account scope changes, and clears scoped cursor state plus saved tokens and target approval on disconnect.
- `WebCDLSyncCoordinator` returns a disabled summary before constructing network requests when the feature gate is off, uses the change ledger to prepare only dirty local upserts, dirty local archives, and explicit retry items for push, skips unchanged already-synced local rows by comparing the sync projection fingerprint instead of the broader local `updatedAt`, filters out local records that cannot satisfy the backend contract, keeps conflicted or rejected rows pending until a later review path clears them, emits soft-delete `archive` changes for previously synced rows that are no longer present locally only when the caller explicitly provides a complete local snapshot, and limits a single push request to the backend default batch size of `100`.
- `WebCDLSyncApplyPlanner` classifies pulled cases and tombstones as inserts, updates, server archives, no-ops, or conflicts before any local write path runs. Pull/apply workflow runs can drain multiple safe server pages up to a bounded page cap, then surface any remaining page as payload-free pending review. The planner refuses to silently overwrite untracked or locally edited records and records safe changed field names for pulled case conflicts without storing field values.
- A newer tombstone for a previously tracked local case remains pending even if the local row is already absent, so a future apply path can clear sidecar sync state before advancing the cursor.
- `WebCDLSyncLocalCaseMapper` can map planned pulled inserts/updates into local `CDLCaseLog` objects while preserving iPhone-only notes, attachments, raw OCR, labels, and handoff fields on updates. It rejects stable-ID mismatches instead of rewriting a local row UUID.
- `WebCDLSyncLocalApplyService` can save planned insert/update changes into a supplied SwiftData `ModelContext` and update the backend/account-scoped sidecar state for those accepted rows. It validates the batch before mutating the context, rolls back on save errors, and rechecks the current local sync-projection fingerprint before updating an existing row so shared-field edits made after sync are left pending instead of overwritten. Pulled updates preserve iPhone-only fields and refresh their sidecar fingerprint.
- `WebCDLSyncPullApplyWorkflow` is an isolated pull-only workflow that fetches backend changes, plans them against the current SwiftData snapshot, applies safe insert/update/archive rows, and stores a count-style summary. Pending summaries break down conflicts, skipped insert/update/archive reasons, additional pull pages, and safe changed field names without storing patient identifiers or case payloads. It preserves the previous pull cursor when an otherwise successful backend response omits `nextCursor` and does not push local edits.
- `WebCDLSyncTwoWayWorkflow` is an isolated off-by-default workflow wrapper that runs pull-apply first and only then runs the push coordinator when no pulled work remains pending. Additional backend pull pages (`hasMore=true`) count as pending before push and after accepted push follow-up pulls, and if the pre-push pull sees a new server change, local pushes are skipped so the phone cannot knowingly push while backend work still needs local apply.
- `WebCDLSyncManualActionRunner` is the Settings action bridge. It refuses disabled test-injection states, paused devices, missing accounts, or missing tokens before constructing a network client, requests a fresh/refreshable access token from Settings when an Entra session exists, runs preview through the coordinator, and runs `Sync Now` through the two-way workflow only after the current iPhone/backend target is approved. The manual path scans the full SwiftData `CDLCaseLog` set so it can detect previously synced local archives, but the push request sends only ledger-prepared changes. First sync for an approved backend/account can still prepare existing unsynced rows; the next sync with no local edits reports those rows as unchanged and sends zero local case changes. `Preview Sync` does not require target approval because it counts prepared local changes without pushing payloads. The Settings result text now includes count-only scanned/prepared/unchanged-not-sent values plus pending reason messages, and the Web Sync settings screen reloads stored count-only pending review categories on open so pending work remains visible after app restart.
- `WebCDLSyncForegroundAutoRunner` can run the same safe two-way workflow when the app launches or returns to the foreground, but only from the last saved Keychain/UserDefaults connection settings and only when the user has saved a token/account, the phone is not paused, the current iPhone/backend target is approved, no stored pending review items exist, and the local retry/backoff window is open. When the saved connection came from Microsoft Entra sign-in, the runner can refresh access through the saved Keychain refresh session before syncing. It also records payload-free foreground status for Settings using only timing, safe skip/failure text, trigger class, retry count, and count-style summary values.
- `WebCDLSyncBackgroundRefreshScheduler` registers a best-effort iOS app-refresh task behind separate `Background Web Refresh` and `Background Upload Pending Changes` Settings toggles that both default Off. It schedules only after the same safe local setup checks pass: saved account, saved token, not paused, target approved, and no pending review items. Background Web Refresh uses the existing pull-only apply workflow. Background Upload Pending Changes can only retry already tracked, due, retriable local change-ledger entries after one approved manual or foreground sync baseline; it does not perform first sync, does not fetch the full local CDL case list, and does not infer archives from a complete local snapshot.
- Pulled tombstones are applied only for previously tracked rows that are already absent locally, or for present rows that still match the last synced sync-projection and iPhone-only field fingerprints and contain no iPhone-only payload values. This keeps iPhone-only notes, labels, attachments, raw OCR, and handoff details from being silently deleted by a server archive without relying on client/server clock comparisons. Legacy sidecar rows that do not yet have an iPhone-only fingerprint backfill the current fingerprint; empty local-only projections can proceed, while rows with local-only payload values keep the current server update/archive pending for future conflict or cleanup UX. Applying a server archive removes only rows with no local-only payload values, clears that row from sidecar tracking so complete-snapshot pushes do not echo the server archive back, and advances the pull cursor only when no conflicts or skipped writes remain. Untracked or locally edited rows remain pending/conflicted.
- The coordinator can prepare outgoing CDL case projections and count pulled cases/tombstones in tests, the planner can classify pending pulled changes, the mapper can prepare insert/update object changes, the apply service has isolated SwiftData insert/update/archive coverage, the pull-apply workflow has isolated server-to-iPhone insert/update/archive coverage, and the two-way workflow has isolated pull-then-push cycle coverage. The workflow is wired to manual Settings actions, foreground local-change auto-sync, foreground pull refresh, pull-only background refresh, and gated Background Upload Pending Changes triggers; it is still not continuous background service behavior.
- Conflict records are resolved only by an explicit Settings action. `Use iPhone Version` pushes one selected case/change using the latest known server sync version; `Use Web Version` pulls the latest available web case or tombstone and applies that selected record locally; `Leave Unresolved` keeps the item pending. New conflicts or backend rejections remain pending with safe reason text. The coordinator still advances only to a verified pull cursor. After accepted local pushes, it performs a follow-up pull and advances past accepted own echoes only when no unrelated backend changes appear. It does not push or advance while `pulledChangesPendingApply` is nonzero, and it does not advance while push conflicts remain. This prevents the phone from skipping unapplied server changes.

Because the current SwiftData model has no sync version column, the shell uses `WebCDLSyncStateStore.perCaseServerSyncVersion[stableId]` as the client-side sidecar for `baseSyncVersion`. First-time pushes use `0`. This avoids a SwiftData schema or `ModelContainer` change until a migration, backup, restore, and rollback plan is approved.

The iOS projection still excludes attachments, images, raw OCR, free-text notes, handoff notes, and unrelated app entities. Adding those fields requires separate PHI/logging/audit review.

## Soft Delete Strategy

- Do not physically delete records through sync during pilots.
- Represent deletes as `deletedAt` plus audit metadata.
- iPhone hard deletes must not be mapped to backend hard deletes. The backend sync API accepts `archive` as a soft-delete/tombstone operation only.
- Restore from backup should be represented as `updateSource: "backup-restore"` if it ever participates in sync.

### iPhone bulk archive and delete hold

An iPhone push checks distinct archive intents before writing records. A clinic database uses the smaller of the configured maximum and the configured percentage of its active CDL cases, rounded down, with a floor of five. The default is 25 items or 5% in a rolling ten-minute window. The exact limit is allowed. Separate counters cover the authenticated actor across devices and the reported client identifier across actors. Case pushes from phones report the account identifier as their client ID. Patients, tasks, assets and cases share these counters. A missing device ID uses the actor counter alone.

| Environment variable | Default | Accepted integers |
|---|---:|---:|
| `IPHONE_BULK_ARCHIVE_MAX_ITEMS` | 25 | 5–10,000 |
| `IPHONE_BULK_ARCHIVE_PERCENT` | 5 | 1–100 |
| `IPHONE_BULK_ARCHIVE_WINDOW_MINUTES` | 10 | 1–1,440 |

Admission counts each record type, stable ID and base version once per identity. It reserves capacity before per-item writes, including for requests that subsequently conflict or fail. A retry of an admitted intent refreshes its reservation. Recently committed case archives also count. Each case archive and each marked patient, task or asset rechecks its reservation inside the item write transaction and keeps its slot through commit. If a batch stalls past its reservation window, the remaining archives are held for review. Database workers share the rolling window across requests and restarts.

PostgreSQL locks the requested actor and client scopes in a fixed order. A lock or statement timeout during admission rolls back the reservation transaction before any batch item is written. The entire push returns HTTP 500 `internal_server_error`. The case push includes `failureCode: "cdl_sync_push_failed"`. The phone can retry the original request. During item processing, each item commits independently. An expired reservation or lock timeout during a reserved write holds the affected item for review. Case pushes also hold subsequent archive items. Ordinary items continue. Other database errors propagate as request-level errors and earlier committed items persist. Each admission and a maintenance pass every 15 minutes remove up to 1,000 unlocked reservations at least one day old. Maintenance runs while the clinic API is running with writes enabled. An in-flight write keeps its reservation until it finishes. Audit history follows its own retention policy.

If an eligible batch would exceed either counter, all its archive or delete-marker items are held. The HTTP 200 per-item response places each held item in `rejected` with `error: "bulk_archive_held"` and a fixed `message` suitable for display. Case items keep `stableId` and `operation: "archive"`. Device-record items keep `stableId`. Other items use their ordinary outcomes. Unauthorized case archives still receive `insufficient_role`. A hold writes one `iphone_sync_archive_held` audit on the metadata record with the authenticated actor, held count and, on a threshold hold, the limit. The audit contains no case identifiers or field values. If the hold audit or that held batch's push-summary audit cannot be recorded within its database timeouts, the API logs a counts-only warning and returns the item outcomes. Ordinary edits in the same batch wait for their required audit writes and commit with them. The response includes all item outcomes once those edits finish. See the [admin restore runbook](incident-bulk-archive-restore.md).

### Archive And Unarchive Authorization

Archive state (`sync.deletedAt`) changes only through the explicit transitions below. Each transition is checked in the backend service layer as well as at the route, so a new caller cannot bypass the role rule.

| Transition | Endpoint | Allowed roles | Version check | Audit action |
| --- | --- | --- | --- | --- |
| Web archive | `DELETE /v1/cdl-cases/:id` | `admin` | Current server version at the time of the request | `soft_delete` |
| iPhone archive | `POST /v1/sync/cdl-cases/push` with `operation: "archive"` | `admin` | The change's `baseSyncVersion` must equal the server `syncVersion` | `iphone_sync_archive` |
| Unarchive | `POST /v1/cdl-cases/:id/unarchive` | `admin` | Body `baseSyncVersion` must equal the server `syncVersion` | `soft_restore` |

Generic writes ignore the supplied `sync.deletedAt`. An operator's direct create targeting an archived ID returns `409 sync_conflict` with a redacted marker and `conflictingFields: ["deletedAt"]`. A direct edit returns `404`, and a legacy batch targeting an archived ID returns a per-item conflict. The iPhone upsert returns a `backend_deleted` conflict for an archived ID. The admin's legacy batch or create for an existing archived ID carries the server's archive state forward. The `update` and `batch_update` audit events only list changed record fields.

Unarchive request body (synthetic values):

```json
{ "baseSyncVersion": 4 }
```

`baseSyncVersion` is required and must be a non-negative safe integer (`0` through `9007199254740991`, `Number.MAX_SAFE_INTEGER`). No other fields are accepted. A successful unarchive clears `deletedAt`, increments `syncVersion`, stamps `updatedAt` with server time, records the authenticated actor as `updatedByUserId`, and returns the restored case envelope. Error responses:

- `400 validation_failed`: missing or invalid `baseSyncVersion` (including any value above `9007199254740991`, such as `9007199254740992`), or a non-UUID `:id`. An iPhone push `archive` change with a `baseSyncVersion` above `9007199254740991` is likewise rejected as `invalid_change`.
- `403 insufficient_role`: the caller is not `admin`.
- `404 not_found`: the case does not exist.
- `409 sync_conflict`: `baseSyncVersion` is stale (any non-negative integer up to `9007199254740991` that differs from the server `syncVersion`; larger values are validation errors, not conflicts), or the case is not archived at that version. This uses the conflict payload shape in [Conflict Strategy](#conflict-strategy), with `conflictingFields: ["deletedAt"]` and the current `serverRecord`.

Every transition is one version-checked write. The archive or unarchive and its audit row are committed together: the audit row is written only when the version-checked update succeeds, a failed audit write rolls back the case change, and a failed version check writes no audit row. Each transition writes exactly one history entry for the case with:

- `action`: `soft_delete`, `iphone_sync_archive`, or `soft_restore`
- `changedFields`: `["deletedAt"]`; an `iphone_sync_archive` entry also records the server-owned retry evidence `baseSyncVersion:<base>`, `syncVersion:<base + 1>`, and `clientId:<push clientId>` (synthetic example: `["deletedAt", "baseSyncVersion:4", "syncVersion:5", "clientId:iphone-synthetic-1"]`). `GET /v1/audit/cdl-cases/:id` returns these entries like any other `changedFields` value. They are sync details, not field names, so a history display should label or omit them. The push `clientId` is the same pseudonymous value already returned as the case's `sync.sourceDeviceId` and as `sourceClient` on the phone's upsert history entries.
- `actorId` and `role`: the authenticated actor
- `timestamp`: server time, equal to the case's new `updatedAt`
- `sourceClient`: `web` for web transitions and `iphone-sync` for iPhone archives

Retrying a transition that already applied writes no further history entries. A repeated web archive returns `404`, a repeated iPhone archive from the same push client and actor (including one that overlaps the request that archived the case) returns `status: "unchanged"` with the existing tombstone and records no `iphone_sync_conflict` entry, and a repeated unarchive returns `409 sync_conflict` because its base version is now stale. The iPhone retry decision uses server-owned history, never the case's sync fields (a generic write such as the legacy batch writer can carry an archived envelope's `updateSource`, `sourceDeviceId`, `updatedAt`, and `updatedByUserId` forward while advancing the version). A phone archive at `baseSyncVersion` B is a retry only when the case is archived at `syncVersion` B + 1 and the case's history has an `iphone_sync_archive` entry by the same actor that recorded `baseSyncVersion:B`, `syncVersion:B+1`, and this push's `clientId`. Every case write is version-checked and advances `syncVersion` by exactly one, so that entry is the write that produced the current version, and nothing has written the case since. The decision does not depend on the order of history entries: two entries can share a server `timestamp` to the millisecond, and a generic write records its entry just after its case write. This is checked before the version-checked write and again after a missed write. Anything else is a `backend_deleted` conflict with an `iphone_sync_conflict` history entry: a later `batch_update`, `update`, or `soft_restore` (it either moves the version past B + 1 or is itself the write that produced B + 1); an archive of the same version by a web admin (`soft_delete`) or by another iPhone client or actor that commits before the phone's version-checked write (even after the phone read the case); and an `iphone_sync_archive` entry missing any of these details, such as a legacy entry written before this release, which recorded only `["deletedAt"]` with `sourceClient: "iphone-sync"` and so cannot show which client archived which version. A phone whose identical archive retry spans the upgrade therefore gets a `backend_deleted` conflict for an already-archived case; the case stays archived and the only new history entry is that `iphone_sync_conflict`.

### Archived Case Reads

- `GET /v1/cdl-cases` and `GET /v1/cdl-cases/:id` serve active records. A missing, or for the caller hidden archived, case on `GET /v1/cdl-cases/:id` returns `404 {"error":"not_found","reason":"case_not_found"}`; an unrouted path returns `404 {"error":"not_found"}` with no `reason`, so a client must require `reason: "case_not_found"` before treating a case as absent. The web desk replaces its case list on refresh. The admin Archived Cases page uses the legacy sync feed and the per-case audit endpoint.
- `GET /v1/sync/cdl-cases` returns full archived envelopes to admins. Viewers and operators receive a redacted archived marker with the same envelope shape. Only the stable ID, sync version, update time, and archive time are copied from the case. Required fields carry fixed placeholders, including an empty patient identifier. Consumers must use `sync.deletedAt` to recognize the marker and remove any active copy.
- `POST /v1/sync/cdl-cases/pull` sends an archived row in the existing `tombstones` array for all roles, including targeted pulls. The Swift client decodes and applies those tombstones through its existing archive handling. Local edits and iPhone-only data can require review. After unarchive, both feeds return the active envelope at its new version.
- Non-admin write conflicts involving an archived server record use the same redacted envelope. The iPhone push conflict retains its required `serverRecord` and uses only `deletedAt` as a conflicting field. Legacy web conflicts use the marker in both record slots.
- `GET /v1/audit/cdl-cases/:id` returns archived history to admins. For viewers and operators, the endpoint returns an empty list for an archived or unknown case. `GET /v1/audit/cdl-cases` filters out conflicts for archived or unknown cases for viewers and operators before applying the limit.
- The iPhone dashboard snapshot's v2 overdue ID list and corresponding overdue count exclude IDs known to be archived for viewers and operators. Admins can read the original snapshot.
- Earlier iPhone builds put an operator's rejected archive into Pending Sync Review. Roll out this server change to clinic phones after they receive the iPhone build that handles the rejection (iPhone commits `7f459ac8`, `0ea70442`, `808a189a` and `1d716a44` on `main`, first passing iOS Tests in run 46044229105): it hides delete for non-admins on connected phones and restores the server copy after a per-item `insufficient_role` archive rejection.

### Case And Audit Paging

**Audit paging is implemented (BE-21). Case-list and archived-case paging are implemented (BE-22).** Paged list requests take a decimal integer `limit` and an opaque `cursor` query parameter. For the first page, send `limit` and omit `cursor`. Responses keep `data` and add `nextCursor`, a string when another page exists and `null` at the end. Send that string as `cursor` with the same endpoint and filters. A malformed cursor or a cursor for a different endpoint, case, filter, or authorization scope returns 400. Apply authorization and archive filters before selecting a page. These list cursors are separate from the iPhone sync cursor.

| Endpoint | Page size and default behavior | Keyset order |
| --- | --- | --- |
| `GET /v1/audit/cdl-cases/:id` | Opt in with `limit` or `cursor`. Default and maximum page size 500. Without either parameter, preserve the full existing history response. | `timestamp DESC, id DESC` |
| `GET /v1/audit/cdl-cases` | Default 50, range 1–100 as today. Add `cursor` to continue the conflict list. | `timestamp DESC, id DESC` |
| `GET /v1/cdl-cases` | Opt in with `limit` or `cursor`. Default 50, range 1–100. Without either parameter, preserve the full active case list. | `COALESCE(sync_xid, '0'::xid8) DESC, stable_id DESC` |
| `GET /v1/archived-cdl-cases` | Admin only. Always paged, default 50, range 1–100. Return archived cases only. | `deleted_at DESC, stable_id DESC` |

Legacy unpaged responses may add `nextCursor: null` without changing their rows. The per-case audit endpoint rejects the nil metadata record ID. Invalid audit paging parameters return HTTP 400 with error code `validation_failed`. Case and conflict audit preserve their existing role visibility. The companion `GET /v1/archived-cdl-cases/:id` is admin-only and returns HTTP 404 with `{ "error": "archived_case_not_found" }` for an unknown or active case. The legacy sync feed keeps its existing shape.

The paged active list uses the server-assigned `sync_xid` with legacy nulls treated as xid 0. Use the xid's decimal string in the opaque cursor and `stable_id` to break ties. Continue with a strict lexicographic comparison below the last tuple. Pages read current state. A write can move an unseen case ahead of the cursor, and archive or unarchive can change membership during traversal. A database restore rebaseline restamps the xids and invalidates active-list cursors. Bind these cursors to the current feed epoch and read the epoch and page from the same database snapshot. On a mismatch, return HTTP 400 `paging_cursor_expired` and have the client restart from the first page. Refresh from the first page to pick up moved rows. Use a separate snapshot or aggregate endpoint for complete exports and counts.

A backend without the archived routes returns HTTP 404 with `{ "error": "not_found" }` on both `/v1/archived-cdl-cases` paths. Only that status and code trigger the existing authorized legacy archived-case read path, including on a direct detail request. Treat `archived_case_not_found` as a missing archived case. If the legacy backend cannot read archived cases, hide those views until the routes are available again. Keep authorization errors visible.

An older list endpoint can omit `nextCursor` or reject the paging parameters with HTTP 400 `validation_failed`. On either response, discard the paging state and restart the list with its legacy request. For conflict audit, keep the supported `limit` and omit `cursor`.

## Conflict Strategy

Two-way editing requires all of the following before an iPhone client is enabled:

- Backend rejects stale writes when `baseSyncVersion` does not match the current record version.
- Conflict payload includes server record, client attempted record, differing fields, timestamps, and sources.
- iPhone app keeps local edits offline and can retry or surface a manual conflict resolution screen.
- Audit log records who changed what, when, from which client, without logging secrets or excessive PHI.
- Rollback path is documented and tested from a `.ccmbackup` export.

Suggested conflict payload:

```json
{
  "code": "sync_conflict",
  "stableId": "00000000-0000-0000-0000-000000000000",
  "serverSyncVersion": 4,
  "clientBaseSyncVersion": 3,
  "conflictingFields": ["status", "receivedFromCdlAt"],
  "resolutionRequired": true
}
```

## Owner Confirmation Needed

- Which fields must appear in the first web read-only dashboard?
- Should raw OCR fields ever leave the device?
- Should notes and handoff notes sync, or remain device-only until a later compliance review?
- What user roles are needed for read-only web access?
- Who can edit cases from the web in a later phase?
- What is the official clinic identity provider or authentication method?
- Which vendors are acceptable for HIPAA/BAA-covered backend, database, hosting, logging, email, and file storage?
- How should iPhone device identity be represented without creating a support burden?
- What is the required manual backup cadence before any sync pilot?
- What exact rollback process is acceptable during clinic hours?
- Which iPhone workflows must sync first, and which web features must reach parity with the iPhone app before replacing local-only workflows?
