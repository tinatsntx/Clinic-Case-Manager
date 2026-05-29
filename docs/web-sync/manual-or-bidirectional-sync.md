# Manual Import, Upload Session, And Bidirectional Sync

The owner goal is real two-way sync and eventual web/iPhone feature parity. The current implementation is intentionally staged so the clinic does not jump from a safe local-first iPhone app to automatic network sync without rollback, conflict, and audit proof.

## What Exists Now

- `.ccmbackup` import: admin-approved, one-time import from an iPhone backup package or `metadata.json` into the web backend.
- One-time upload session: admin creates a short-lived session/code, and the iPhone can upload a metadata-only CDL case export during that approved window.
- Bidirectional sync API foundation: backend-only `pull` and `push` endpoints for CDL cases, disabled by default through `IPHONE_BIDIRECTIONAL_SYNC_ENABLED=false`.
- iPhone sync client shell: disabled-by-default DTOs, API client, local state store, and coordinator that can preview/push CDL case sync payloads in tests, but returns `disabled` before making network calls while `WebCDLSyncFeature.isEnabled=false`. Pulled backend changes are counted as pending apply and are not written into SwiftData yet.
- iPhone sync connection controls: Settings now includes a Web Sync screen that validates the approved API origin, stores a local session token in Keychain, supports pause/disconnect, and clears local cursor state. The screen is still gated off and cannot run live sync while `WebCDLSyncFeature.isEnabled=false`.
- iPhone pulled-change apply planner: a pure, non-mutating planner classifies pulled web changes as inserts, updates, soft-delete archives, no-ops, or conflicts before any future SwiftData write path is enabled.
- iPhone pulled-case mapper: a pure mapper can create or update local CDL case objects from planned insert/update records while preserving iPhone-only notes, attachments, raw OCR, labels, and handoff fields. It is not wired to a SwiftData save path yet.

None of these means the iPhone is automatically syncing yet.

## What The Backend Sync API Provides

When explicitly enabled in a safe test environment, the backend can:

- Let viewer-or-higher clients pull changed CDL case records and tombstones after an opaque cursor through `POST /v1/sync/cdl-cases/pull`.
- Let operator/admin clients push CDL case `upsert` and `archive` changes through `POST /v1/sync/cdl-cases/push`.
- Reject stale writes with conflict responses based on `baseSyncVersion`.
- Keep deletes as archive/soft-delete tombstones only.
- Record metadata-only audit events for pull, push, conflict, and archive activity.

The API excludes attachments, images, raw OCR, free-text notes, backup packages, and unrelated iPhone app entities.

## What Still Has To Be Built For Real Two-Way Sync

- Real OIDC/native token acquisition instead of manual local token entry for pilot setup.
- Enabled preview/sync-now actions that call the coordinator only after the iOS and backend gates are explicitly approved.
- Background and foreground sync policy that preserves local-first clinic use.
- Retry queue for offline edits.
- Conflict screen that never silently overwrites local iPhone data.
- Applying pulled backend changes and tombstones into SwiftData through a migration-safe path; the current planner/mapper only classifies and maps what would be applied.
- Per-record sync status, last synced time, and actionable error states.
- Physical-device proof that no network calls happen when sync is disabled.
- PHI production resource gate, backup/restore proof, log review, and owner signoff before any real clinic data sync.

## Web/iPhone Feature Parity Direction

The web app should eventually support the same clinic workflows as the iPhone app. That is larger than syncing CDL cases. It includes import paperwork, receive case sheet, doctor reports, App Lock expectations, backup/restore workflow, operational assets, and any future AI or webhook workflows that the owner approves for web use.

Build parity incrementally:

1. CDL case two-way sync foundation.
2. iPhone client connection and disabled manual sync controls.
3. Enabled manual sync with pulled-change apply, conflict, and offline safety.
4. CDL workflow parity in the web app.
5. Additional iPhone workflow parity only after field-level PHI/logging/audit requirements are reviewed.

## Safety Defaults

Keep these values unless a specific non-PHI sync test window is approved:

```text
IPHONE_BIDIRECTIONAL_SYNC_ENABLED=false
WebCDLSyncFeature.isEnabled=false
IPHONE_BACKUP_IMPORT_ENABLED=false
IPHONE_IMPORT_SESSION_ENABLED=false
IPHONE_SYNC_ENABLED=false
```

Do not enter PHI into non-PHI rehearsal or synthetic staging databases, and do not enable iPhone sync against any backend that has not passed the PHI production resource gate.
