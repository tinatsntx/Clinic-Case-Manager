# Manual Import, Upload Session, And Bidirectional Sync

The owner goal is real two-way sync and eventual web/iPhone feature parity. The current implementation is intentionally staged so the clinic does not jump from a safe local-first iPhone app to automatic network sync without rollback, conflict, and audit proof.

## What Exists Now

- `.ccmbackup` import: admin-approved, one-time import from an iPhone backup package or `metadata.json` into the web backend.
- One-time upload session: admin creates a short-lived session/code, and the iPhone can upload a metadata-only CDL case export during that approved window.
- Bidirectional sync API foundation: backend-only `pull` and `push` endpoints for CDL cases, disabled by default through `IPHONE_BIDIRECTIONAL_SYNC_ENABLED=false`.
- iPhone sync client: DTOs, approved-host API client, local state store, coordinator, pull/apply, and two-way workflow are now available in the normal iPhone build. Sync is still paused by default and will not call the backend until the operator signs in or saves a session token, the backend verifies identity through `/v1/me`, the phone is resumed, the device/backend target is explicitly approved on the phone, and the backend `IPHONE_BIDIRECTIONAL_SYNC_ENABLED` flag is enabled.
- iPhone sync connection controls: Settings now includes a Web Sync screen that validates the approved API origin, signs in through Microsoft Entra device-code flow, verifies the returned access token through backend `/v1/me`, stores access/refresh sessions in Keychain, fills the local sync account scope from the backend-verified actor ID, keeps manual local token entry as an advanced fallback, supports pause/disconnect, clears local cursor state, requires explicit sync target approval before `Sync Now`, `Foreground Auto-Sync`, `Background Web Refresh`, or `Background Upload Retry` can run, can show count-only scanned/prepared/unchanged-not-sent and pending reason messages after manual preview/sync, reloads stored pending review categories on open, provides a `Pending Sync Review` conflict section with safe field names and explicit `Use iPhone Version`, `Use Web Version`, and `Leave Unresolved` actions, and shows the latest payload-free automatic sync status. `Foreground Auto-Sync` is off by default. When the operator turns it on, local CDL save/receive/import/archive paths mark a payload-free dirty ledger entry, then schedule a debounced foreground-only run of the same two-way workflow while the app is open. A separate foreground web-refresh scheduler also checks for backend CDL changes about once per minute while the app is active, on unlock/foreground return, and immediately after the toggle is turned on; that refresh is pull-only and does not push local rows unless the local-change debounce separately queued a sync. Both foreground paths use only the last saved Keychain/UserDefaults connection and skip when the foreground toggle is off, the phone is paused, the saved account/token is missing, the sync target is not approved, pending review items exist, or another sync is already running. Background Upload Retry can only retry due, retriable ledger entries and never performs first sync or a full local scan. When the saved connection came from Entra, manual and automatic sync can refresh access from the Keychain refresh session before calling the backend. Conflict resolution is manual only: `Use iPhone Version` pushes just the selected case/change with the latest known server sync version, `Use Web Version` applies the latest pulled web case or tombstone locally, and `Leave Unresolved` keeps the item pending. The automatic status and review state store timing, safe skip/failure text, retry count, trigger class, summary counts, stable UUIDs, reason codes, version numbers, changed field names, attempt timing, and conflict/rejection state only; they do not store tokens, hidden backend payloads, notes, OCR, attachments, or raw case payload values.
- iPhone sync retry queue: the payload-free change ledger tracks retry count, next retry time, last safe retry reason, and retry category for pending local upserts/archives. Retryable failures such as network/server/rate-limited/auth-transient errors stay queued with deterministic foreground backoff; conflicts, validation rejections, insufficient role, target approval gaps, sync-disabled responses, and payload-too-large responses remain pending but do not auto-retry. Settings -> Web Sync shows pending/retry counts, next retry time, last retry reason, and a manual `Retry Pending Changes` action. The retry path uses the same manual sync safety gates and does not add background timers, raw payload logging, token storage, SwiftData schema changes, or `ModelContainer` changes.
- Synthetic Sync Smoke: Settings -> Web Sync now includes a manual `Run Synthetic Sync Smoke` action. It creates one temporary synthetic CDL DTO (`SYNTHETIC, S9701` / `SYNC-SMOKE-S9701`), pushes it through the same `/v1/sync/cdl-cases/push` API, verifies it through `/v1/sync/cdl-cases/pull`, archives it through the same sync archive path, and reports count-only pass/fail results. The runner does not read `CDLCaseLog` rows from SwiftData and does not upload the phone's real local CDL case snapshot.
- iOS best-effort background work now has separate `Background Web Refresh` and `Background Upload Retry` settings that both default Off. The app declares the background fetch mode and a permitted refresh task identifier, schedules only when at least one background setting is enabled and the saved sync setup is safe, and runs only when iOS grants a refresh window. Background Web Refresh remains pull-only. Background Upload Retry may retry due, retriable changes already recorded in the local ledger, but it never performs first sync, never fetches the full local CDL case list, and never infers archive pushes from a complete local snapshot. This is not continuous background service behavior; iOS decides when and whether refresh runs.
- iPhone pulled-change apply planner: a pure, non-mutating planner classifies pulled web changes as inserts, updates, soft-delete archives, no-ops, or conflicts before any SwiftData write path runs. For pulled case conflicts, it records safe field names such as `status` or `receivedFromCdlAt`, never field values.
- iPhone pulled-case mapper and local apply service: pulled inserts/updates can be mapped and applied to SwiftData while preserving iPhone-only notes, attachments, raw OCR, labels, and handoff fields. Safe pull/apply runs now drain multiple server pages in one pilot sync cycle up to a bounded page cap, and any remaining page is surfaced as payload-free pending review instead of silently advancing past it. Server archives apply only when the local row is safe to remove; rows with iPhone-only payload values stay pending for future conflict/cleanup UX.
- Web doctor queues, reports, and receive shortcut: the web app now has a Doctors view that groups synced CDL cases by provider, summarizes open/overdue/review work, and lets staff drill into each provider's case list. It also has a Reports view that drafts daily doctor CDL case status reports for copy/download from synced case data, plus detail-page receive actions for closing or reopening cases returned from CDL. These are CDL workflow parity slices, not full iPhone feature parity by themselves.
- Web live CDL refresh: while a signed-in web session is visible, the web app polls the existing read-only health/list/detail endpoints about every 30 seconds by default, updates dashboard/list/detail views when safe, exposes `Last refreshed`, `Refresh now`, and failure status in the shell, pauses while the tab is hidden, and refreshes once when visible again. Dirty create/edit forms are not overwritten; they show `New updates available` until the operator saves, cancels, or discards. This is polling only, not WebSockets or push notifications, and it does not call backend write endpoints.
- Expanded CDL field parity: the sync DTO, backend database/API, iPhone apply path, backup import, and web detail/create/edit screens now carry the safe scalar operational fields `digitalCase`, `deliveryMode`, `shipDate`, `estimatedArrivalAtCdl`, and `nextWalkoverDate`. These fields participate in conflict field names and audit changed-field metadata only; raw values are not logged.

None of these means the iPhone is automatically syncing immediately after install. It becomes live only after the operator signs in, resumes sync on the phone, approves that specific iPhone/backend target, and the approved backend enables `IPHONE_BIDIRECTIONAL_SYNC_ENABLED=true`.

## What The Backend Sync API Provides

When explicitly enabled in a safe test environment, the backend can:

- Let viewer-or-higher clients pull changed CDL case records and tombstones after an opaque cursor through `POST /v1/sync/cdl-cases/pull`.
- Let operator/admin clients push CDL case `upsert` and `archive` changes through `POST /v1/sync/cdl-cases/push`.
- Reject stale writes with conflict responses based on `baseSyncVersion`.
- Keep deletes as archive/soft-delete tombstones only.
- Record metadata-only audit events for pull, push, conflict, and archive activity.

The API excludes attachments, images, raw OCR, free-text notes, backup packages, labels/display aliases, handoff notes/proof attachments, AI prompts/responses, Google Sheets state, audit records, and unrelated iPhone app entities.

## What Still Has To Be Built For Real Two-Way Sync

- Future production background push policy, if ever approved, that preserves local-first clinic use while the app is suspended. Current background upload behavior is limited to the disabled-by-default tracked retry path; first sync and normal local-change uploads remain foreground/manual.
- Physical-device proof of the foreground retry queue with a non-PHI local edit while network/backend access is temporarily unavailable.
- Broader offline retry UX for conflict/rejection cases that need later operator review windows.
- Per-field merge UX beyond the current explicit whole-case `Use iPhone Version` or `Use Web Version` choices.
- Per-record sync status, last synced time, and actionable error states.
- Physical-device proof that no network calls happen when sync is disabled.
- Physical-device synthetic sync smoke using Settings -> Web Sync -> Run Synthetic Sync Smoke against an approved non-PHI target. This should be the first live phone/backend proof because it exercises the real sync API without serializing real local CDL cases.
- Physical-device two-way smoke on a synthetic-only iPhone data set, or on a separate clean PHI production backend after owner signoff. Do not approve a non-PHI rehearsal target on a phone that contains real clinic data, because first sync for an approved backend/account can still prepare existing unsynced local CDL rows and upload local case payloads.
- PHI production resource gate, backup/restore proof, log review, and owner signoff before any real clinic data sync.

## Web/iPhone Feature Parity Direction

The web app should eventually support the same clinic workflows as the iPhone app. That is larger than syncing CDL cases. It includes import paperwork, receive case sheet, doctor reports, App Lock expectations, backup/restore workflow, operational assets, and any future AI or webhook workflows that the owner approves for web use.

Build parity incrementally:

1. CDL case two-way sync foundation.
2. iPhone client connection, manual sync controls, payload-free change tracking, and off-by-default foreground/background refresh.
3. Conflict and offline retry UX for routine two-way sync operations.
4. CDL workflow parity in the web app, including doctor-centric queues, case lifecycle controls, audit visibility, reporting/export needs, and receive/check-in workflow shortcuts.
5. Web freshness/coordination polish such as live read-only refresh, safe dirty-form update notices, and eventually owner-approved push/WebSocket behavior if needed.
6. Additional iPhone workflow parity only after field-level PHI/logging/audit requirements are reviewed.

## Safety Defaults

Keep these values unless a specific non-PHI sync test window is approved:

```text
IPHONE_BIDIRECTIONAL_SYNC_ENABLED=false
IPHONE_BACKUP_IMPORT_ENABLED=false
IPHONE_IMPORT_SESSION_ENABLED=false
IPHONE_SYNC_ENABLED=false
```

The iPhone client is available in normal builds but stays paused by default. `Preview Sync` may run without sync target approval because it counts prepared local changes without pushing local payloads. `Sync Now` and foreground auto-sync require explicit approval for the current iPhone/backend target before they can scan local CDL rows and push ledger-prepared changes. `Foreground Auto-Sync` has its own persisted Settings toggle and defaults Off; turning it off cancels any pending debounced local-change run and foreground web-refresh loop, but it does not affect manual `Sync Now`. `Background Web Refresh` and `Background Upload Retry` are separate persisted Settings toggles that also default Off and schedule only after the same saved sign-in/resume/target-approval/pending-review gates pass. Background Web Refresh is pull-only and may apply safe web changes when iOS allows a refresh window. Background Upload Retry may send only already tracked, due, retriable local ledger changes; it never performs first sync, never scans the full local CDL list, and never infers missing-row archives. First sync for an approved backend/account can still prepare existing unsynced rows, but only through foreground/manual paths. Later local save/receive/import/archive paths mark only the touched stable ID dirty, and later syncs with no local edits report rows as unchanged and send zero local case changes. Foreground web-refresh ticks are pull-only, run only while the app is active/unlocked, and skip while disabled, paused, missing setup, target approval is missing, another sync is running, or unresolved pending review items exist.

`Run Synthetic Sync Smoke` also requires the phone/backend target approval and a valid web sync session, but it uses an internally generated synthetic payload only. It does not fetch or serialize the real local CDL case list. If cleanup fails, the result names the synthetic identifier and asks an operator/admin to clean up the synthetic case in the web app.

The Settings screen shows the last foreground or background-refresh check outcome so pilot operators can tell whether sync recently ran, skipped, or failed. That status is deliberately payload-free and is safe for local troubleshooting: it keeps dates, retry count, safe skip/failure text, trigger class, and count-style sync summaries only.

The `Pending Sync Review` section is also payload-safe. It shows the local case label the iPhone already displays, a safe reason, and changed field names only. It does not show raw JSON, server payload values, tokens, notes, OCR, attachments, or hidden backend fields. The user must explicitly choose which side wins; there is no automatic overwrite.

The retry queue is payload-safe too. It stores stable IDs, operation type, retry count, next retry time, safe reason/category text, and attempt timing only. It does not store case payload values, tokens, notes, OCR, attachments, or hidden backend fields. `Retry Pending Changes` is foreground-only and runs only after the same sign-in, resume, target approval, and backend flag gates as `Sync Now`. Due retries are checked by both the local-change foreground runner and the active-app foreground refresh loop, so a queued retry can proceed after its backoff expires without requiring another case edit.

For pilot sign-in, use `Settings -> Web Sync -> Start Microsoft Sign-In`. The iPhone requests a Microsoft device code for the Clinic Case Manager Entra app with `openid profile email offline_access` and `ClinicCaseManager.Access`, shows only the user code and Microsoft verification URL, stores returned access/refresh tokens only in Keychain, then calls backend `/v1/me` to require `authMode=oidc` before saving the backend actor ID as the local sync scope. Do not paste tokens into GitHub, ChatGPT, docs, screenshots, or support messages.

The standard unsigned IPA now contains the Web Sync screen and live client. The old pilot-only workflow flag has been removed; the phone still needs explicit sign-in/resume and the backend sync flag before any network sync can succeed.

Do not enter PHI into non-PHI rehearsal or synthetic staging databases, and do not enable iPhone sync against any backend that has not passed the PHI production resource gate.
