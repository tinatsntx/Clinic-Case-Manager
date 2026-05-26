# Implementation Plan

The rollout must stay small, reversible, and biased toward the current local-first iPhone workflow. Each PR should have one primary purpose and a rollback path.

## PR A: Architecture Docs and Risk Register Only

Allowed files:

- `docs/web-sync/**`
- Optional documentation-only pointer in `AGENTS.md`

Prohibited files:

- `Sources/**`
- `Supporting/**`
- `project.yml`
- `.github/workflows/**`
- `ai-proxy/**`
- Any production endpoint, credential, token, database URL, or secret

Validation commands:

- `git diff --name-only`
- `git diff --check`
- `Test-Path docs/web-sync/README.md`
- `Test-Path docs/web-sync/current-ios-architecture.md`
- `Test-Path docs/web-sync/data-contract-v1.md`
- `Test-Path docs/web-sync/security-and-compliance-checklist.md`
- `Test-Path docs/web-sync/implementation-plan.md`
- `Test-Path docs/web-sync/risk-register.md`
- `rg -n "FIXME|CHANGEME|dummy-token|example-secret" docs/web-sync`

Rollback plan:

- Revert the documentation commit.

Manual QA gates:

- Confirm no runtime app behavior changed.
- Confirm no Swift files, workflows, or build config changed.
- Confirm no secrets, production endpoints, PHI, or PII were added.

## PR B: Tests and DTO/Export Mapping for `CDLCaseLog`

Allowed files:

- `Tests/**`
- New DTO/export files under a clearly named non-runtime or test-support path, if needed
- `docs/web-sync/**`

Prohibited files:

- SwiftData model schema changes
- `Sources/ClinicCaseManagerAgentApp.swift`
- App launch behavior
- Backup/restore runtime behavior
- Import paperwork runtime behavior
- Receive case sheet runtime behavior
- Sheets or AI proxy runtime behavior
- Live sync clients or endpoints

Validation commands:

- `xcodegen generate --spec project.yml`
- `xcodebuild -project ClinicCaseManagerAgent.xcodeproj -scheme ClinicCaseManagerAgentTests -destination "platform=iOS Simulator,name=iPhone 16" test`
- `git diff --check`

Rollback plan:

- Revert DTO/test commit. Because runtime behavior must not change, rollback should not require data migration.

Manual QA gates:

- Confirm all DTO tests use synthetic data only.
- Confirm no SwiftData fields, migrations, or `ModelContainer` registrations changed.
- Confirm mapped fields match `docs/web-sync/data-contract-v1.md`.

## PR C: Local/Dev Backend Skeleton With Synthetic Data Only

Allowed files:

- New backend directory such as `sync-backend/` or `apps/sync-backend/`
- Backend tests
- Backend README/config examples with placeholder values only
- `docs/web-sync/**`

Prohibited files:

- iOS runtime integration
- Production database URLs
- Production deployment secrets
- Real patient fixtures
- Changes to existing `ai-proxy` behavior unless the PR is explicitly scoped to docs only

Validation commands:

- Backend package install command selected for the stack
- Backend unit tests
- Backend lint/typecheck if configured
- `git diff --check`
- Secret/fixture scan for obvious PHI or credentials

Rollback plan:

- Remove the backend skeleton directory and docs updates.

Manual QA gates:

- Confirm backend uses synthetic records only.
- Confirm no iPhone app network calls point at the backend.
- Confirm no production deploy target is configured.

## PR D: Chrome Web App Read-Only Dashboard Against Dev Backend

Allowed files:

- New web app directory such as `web/` or `apps/web/`
- Web app tests
- Read-only API client for dev/mock backend
- `docs/web-sync/**`

Prohibited files:

- Editing, deletion, or mutation UI
- Production auth shortcuts
- iOS sync client
- Real patient fixtures or screenshots
- Live production endpoints

Validation commands:

- Web package install command selected for the stack
- Web lint/typecheck/build if configured
- Web tests if configured
- Browser smoke check in Chrome or Chromium against synthetic data
- `git diff --check`

Rollback plan:

- Remove the web app directory and docs updates.

Manual QA gates:

- Confirm dashboard is read-only.
- Confirm data is synthetic.
- Confirm no PHI appears in fixtures, screenshots, or logs.

## PR E: iOS Sync Client Behind Disabled Feature Flag

Allowed files:

- New sync DTO/client files under `Sources/Services/Sync/` or similar
- New tests under `Tests/**`
- Feature flag defaults that keep sync disabled
- `docs/web-sync/**`

Prohibited files:

- Enabled-by-default sync
- SwiftData schema changes without explicit migration PR
- App launch behavior changes
- Backup/restore changes
- Import paperwork, receive sheet, doctor report, Sheets, or AI proxy behavior changes
- Production credentials or endpoints

Validation commands:

- `xcodegen generate --spec project.yml`
- `xcodebuild -project ClinicCaseManagerAgent.xcodeproj -scheme ClinicCaseManagerAgentTests -destination "platform=iOS Simulator,name=iPhone 16" test`
- `xcodebuild -project ClinicCaseManagerAgent.xcodeproj -scheme ClinicCaseManagerAgent -destination "platform=iOS Simulator,name=iPhone 16" build`
- `git diff --check`

Rollback plan:

- Disable feature flag, revert sync client commit, and confirm local-only app still launches with existing data.

Manual QA gates:

- Confirm sync is off by default.
- Confirm offline app workflow is unchanged.
- Confirm no network call occurs unless the disabled flag is intentionally enabled in dev.

## PR F: One-Way Sync Pilot With Manual Backup/Restore Gate

Allowed files:

- Sync client files
- Backend ingestion/read-only files
- Sync tests
- Pilot-only docs and operator runbook

Prohibited files:

- Two-way web editing
- Hard deletes
- Destructive migrations
- Sync without fresh backup
- Production rollout without owner-approved vendor/security posture

Validation commands:

- iOS unit tests and build on macOS/Xcode
- Backend tests
- Web read-only tests
- End-to-end pilot test with synthetic data
- Backup export and restore rehearsal
- `git diff --check`

Rollback plan:

- Turn off sync flag.
- Stop backend ingestion.
- Restore the latest verified `.ccmbackup` if local data is affected.
- Keep the iPhone app usable offline.

Manual QA gates:

- Create a fresh backup before pilot.
- Verify restore path before pilot.
- Confirm pilot uses approved environment and access controls.
- Confirm one-way direction and expected records.
- Confirm clinic workflow can continue if sync is disabled mid-day.

## PR G: Two-Way Sync After Conflict, Audit, Rollback, and QA Are Proven

Allowed files:

- Conflict resolution UI and services
- Backend write endpoints
- Audit logging
- Role-based authorization
- Sync tests, integration tests, and runbooks

Prohibited files:

- Blind last-write-wins behavior
- Hard deletes during pilot
- Editing without audit entries
- Editing without authorization enforcement
- Production rollout without successful one-way pilot

Validation commands:

- Full iOS test suite and build
- Backend tests, lint, and typecheck
- Web tests, lint, and build
- End-to-end conflict tests
- Backup/restore rollback drill
- Manual QA checklist from `QA_CHECKLIST.md`
- GitHub Actions `Build iOS IPA (unsigned)` verification

Rollback plan:

- Disable web writes and iOS sync writes.
- Revert to read-only web mode.
- Restore from backup if local data is compromised.
- Preserve audit logs for incident review.

Manual QA gates:

- Owner-approved conflict scenarios pass.
- Audit trail is reviewed.
- Role permissions are tested.
- Offline edits and later reconnect behavior are tested.
- Clinic staff understand how to stop sync and return to local-only operation.
