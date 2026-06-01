# ChatGPT Codex Handoff

This file is the local coordination log for the autonomous Codex/ChatGPT Pro loop.
It must not contain secrets, tokens, PHI, credentialed URLs, screenshots, raw logs, or real account identifiers.

## 2026-06-01 Continuation Note

- Current clean worktree: `C:\Users\mstin\.codex\worktrees\ccm-autonomous-loop`
- Current branch for active work: `main`, tracking `origin/main`
- Main SHA at start of this continuation: `4b764c769d40cb740f1d3ad44a10c6df97727028`; use `git rev-parse HEAD` for the latest pushed docs refresh commit.
- Owner workflow override: work directly on `main`, commit, push, and ship from `origin/main`; avoid feature branches and PRs unless direct main push is blocked.
- Original checkout note: `C:\Users\mstin\code\Clinic-Case-Manager` is on an older dirty branch and is intentionally left untouched.
- Chrome coordination status: the Codex Chrome Extension/native host checks report installed, enabled, and correct, but `setupBrowserRuntime` timed out because the browser bridge lacks `nodeRepl.nativePipe` in this context. Computer Use can reach the existing ChatGPT Pro project chat in Chrome and remains the active coordination path.
- Latest visible ChatGPT Pro step: `test: add automated CDL bidirectional sync smoke harness`. This is already present on current `main` in `Tests\Services\WebCDLSyncBidirectionalSmokeHarnessTests.swift` from commit `f3292a7`.
- Current action: keep docs/handoff aligned with the clean PHI production cutover, physical iPhone synthetic smoke proof, and remaining owner/business gates.

## Session Baseline

- Date: 2026-05-28
- Repository: `tinatsntx/Clinic-Case-Manager`
- Worktree: `<local-codex-worktree>\ccm-autonomous-loop`
- Branch: `codex/iphone-backup-import-web-sync`
- Base SHA: `276e10acc0f6afb677814841581c568b924305de`
- Main status at baseline: no open PRs found before this autonomous loop handoff.
- Original checkout note: `<local-repo-checkout>\Clinic-Case-Manager` had unrelated local changes before this loop. This worktree was created to avoid touching or reverting them.

## Stack Summary

- iOS app:
  - SwiftUI + SwiftData under `Sources/` and `Supporting/`.
  - XcodeGen project definition in `project.yml`.
  - Minimum iOS deployment target: iOS 17.
  - Local iOS build/test requires macOS/Xcode and cannot run on this Windows host.
- Web sync backend:
  - `sync-backend/`
  - Node.js 20+, TypeScript, Fastify, Postgres, Zod, `jose`, Vitest.
  - Auth modes: `AUTH_MODE=token` for local/synthetic/service bridge use; `AUTH_MODE=oidc` for production staff auth path.
  - Key scripts: `npm test`, `npm run build`, `npm audit --audit-level=high`, `npm run preflight:production`, `npm run smoke:production`, `npm run drill:db-restore`.
- Web app:
  - `web/`
  - React 18, TypeScript, Vite, `oidc-client-ts`, Vitest/testing-library.
  - Key scripts: `npm test`, `npm run build`, `npm audit --audit-level=high`.
- AI proxy:
  - `ai-proxy/`
  - Node.js 20+, ESM, native Node test runner.
  - Key scripts: `npm test`, `npm start`, `npm run dev`.
- Local web sync stack:
  - `docker compose -f docker-compose.web-sync.yml up --build`
  - Web: `http://localhost:5173`
  - Backend health: `http://localhost:8788/health`

## CI And Verification

- Owner workflow override as of 2026-06-01:
  - Work directly on `main` and push to `origin/main`.
  - Do not create new feature branches or PRs unless GitHub branch protection or another hard repository rule blocks direct main pushes.
  - If direct main push is blocked, report the exact blocker and use the smallest possible PR only as a fallback.
  - Use targeted validation instead of reflexively running every expensive/repetitive check for every change. For docs-only changes, prefer `git diff --check` plus secret/PII scan. For backend/web runtime changes, run the affected package tests/build/audit and compose/security gates as relevant. For iOS/Swift changes, rely on GitHub iOS Tests for compile proof from this Windows host, and avoid rerunning unrelated web/backend suites unless the change touches them.
- Web Sync CI: `.github/workflows/web-sync-ci.yml`
  - Jobs: `backend`, `web`, `compose-config`, `security-scan`, `artifact-guard`.
  - Runs backend/web tests, builds, `npm audit --audit-level=high`, Docker compose config, secret-pattern scanning, and generated artifact guards.
- iOS unsigned build CI: `.github/workflows/build-ios-ipa.yml`
- AI proxy CI: `.github/workflows/ai-proxy-ci.yml`

## Current Product State

- Non-PHI production rehearsal is technically complete, and separate clean PHI production resources now exist.
- Custom domains currently point to the clean PHI production stack:
  - Web: `https://www.cliniccasemanager.app`
  - API: `https://api.cliniccasemanager.app`
- Current custom-domain and production evidence:
  - Backend service: `clinic-case-manager-sync-backend-phi-production`.
  - Web service: `clinic-case-manager-web-phi-production`.
  - Database: `clinic-case-manager-sync-phi-production-db`, clean-start verified with `total=0`, `active=0`, and `audit=0`.
  - API health and web root return HTTP `200`.
  - Live CSP `connect-src` is exactly `'self' https://api.cliniccasemanager.app https://login.microsoftonline.com`.
  - Microsoft Entra OIDC login works on the cut-over PHI custom-domain web app.
  - Backend `/v1/me` verifies the signed-in actor/role; latest interactive Chrome smoke verified `admin`.
  - Viewer/operator/admin roles have been proven.
  - Browser create/edit/archive, CLI smoke, conflict handling, audit lookup, archive/soft-delete cleanup, and isolated restore evidence have been proven with synthetic/non-PHI data.
  - Active cases returned to `0`.
  - Physical iPhone synthetic sync smoke passed against the non-PHI prod-rehearsal backend during a time-boxed `IPHONE_BIDIRECTIONAL_SYNC_ENABLED=true` window; the gate was closed afterward.
- Safety gate:
  - Do not enter PHI until owner GO, BAA/HIPAA/vendor posture, final pilot scope, backup/log ownership, rollback owner, and final production preflight are recorded.
  - iPhone sync remains gated and must not be enabled for real clinic data without explicit owner approval for the clean PHI production backend/account.

## Environment And Config Patterns

- Backend env examples: `sync-backend/.env.example`
- Web env examples: `web/.env.example`
- AI proxy env examples: `ai-proxy/.env.example`
- Production OIDC values are configured through environment variables and must not be committed.
- `OIDC_REQUIRED_MFA_VALUE` is required whenever `OIDC_MFA_CLAIM` is set.
- `OIDC_AUTH_DIAGNOSTICS_ENABLED` must remain `false` outside narrow non-PHI troubleshooting.

## ChatGPT Pro Coordination Log

### 2026-05-28 - Initial Handoff Prepared

- Action: Baseline repository structure, stack, CI, scripts, current web-sync production-rehearsal state, and PHI gate were inspected and summarized.
- Result: Chrome extension-backed access was established through the bundled browser client. Claimed the existing ChatGPT Pro project chat titled `Clinic Case Manager - Web app sync query` and sent the initial handoff prompt.

### 2026-05-28 - ChatGPT Pro Step 1 Received

- Goal from ChatGPT Pro: add a PHI production resource separation gate so the working custom-domain rehearsal stack cannot be mistaken for clean PHI production.
- Scope: script, tests, docs, and this handoff file. No runtime app behavior, no iPhone runtime files, no PHI deployment, and no PHI data.
- Planned command: `cd sync-backend && npm run preflight:phi-production -- --env-file ..\.env.phi-production.local`

## Implementation Log

### Step 1 - PHI Production Resource Gate

- Added `scripts/web-sync-phi-production-gate.mjs`.
- Added `sync-backend` npm script `preflight:phi-production`.
- Added `sync-backend/tests/phiProductionGate.test.ts`.
- Updated PHI pilot, production deployment, readiness audit, and prod-rehearsal docs to require the new gate.
- Verification passed locally. No commit or PR was created because the standing instruction says not to commit unless explicitly asked.

### Step 3 - iPhone Backup Import For Web Sync

- Inspected the iPhone backup/export code and confirmed the current backup is a `.ccmbackup` package with `metadata.json` plus `images/`; the current metadata schema is version `5`, with legacy JSON support.
- Added disabled-by-default backend import config for `IPHONE_BACKUP_IMPORT_ENABLED` and `IPHONE_BACKUP_IMPORT_MAX_BYTES`.
- Added admin-only backend endpoints for dry-run and commit:
  - `POST /v1/imports/iphone-backup/dry-run`
  - `POST /v1/imports/iphone-backup/commit`
- Added import service behavior for CDL case projection only: idempotent inserts, newer-iPhone updates, backend-newer conflicts, metadata-only audit action, no hard delete, no attachment/photo/OCR/raw-note import.
- Added admin-only web import UI with upload, count-only preview, commit, safe warnings, and no raw case preview.
- Added docs at `docs/web-sync/iphone-backup-import.md` and linked the import gate from go-live docs.
- Targeted validation passed:
  - `cd sync-backend && npm test -- iphoneBackupImport`
  - `cd sync-backend && npm test -- iphoneBackupImportDocs`
  - `cd sync-backend && npm run build`
  - `cd web && npm test -- App`
  - `cd web && npm run build`

### Step 4 - Bidirectional CDL Case Sync API Foundation

- Added disabled-by-default backend config for `IPHONE_BIDIRECTIONAL_SYNC_ENABLED`, `IPHONE_BIDIRECTIONAL_SYNC_MAX_BATCH`, and `IPHONE_BIDIRECTIONAL_SYNC_MAX_BYTES`.
- Added backend-only sync endpoints:
  - `POST /v1/sync/cdl-cases/pull`
  - `POST /v1/sync/cdl-cases/push`
- Pull returns deterministic active case pages and tombstones after opaque cursors.
- Push supports partial batches for `upsert` and `archive`, reuses existing service compare-and-swap paths, keeps archive as soft delete only, returns conflicts/rejections without failing the whole batch, and treats repeated identical pushes as idempotent.
- Added metadata-only audit actions for `iphone_sync_pull`, `iphone_sync_push`, `iphone_sync_conflict`, and `iphone_sync_archive`.
- Updated docs to distinguish one-time import/upload sessions from real two-way sync, and to record web/iPhone feature parity as the north-star roadmap rather than the current state.
- No iPhone runtime files, SwiftData schema, `ModelContainer`, web runtime, PHI production, or live iPhone sync enablement were changed.
- Validation passed locally:
  - `cd sync-backend && npm ci`
  - `cd sync-backend && npm test -- cdlCaseSync`
  - `cd sync-backend && npm test`
  - `cd sync-backend && npm run build`
  - `cd sync-backend && npm audit --audit-level=high`
  - `cd web && npm ci`
  - `cd web && npm test`
  - `cd web && npm run build`
  - `cd web && npm audit --audit-level=high`
  - `docker compose -f docker-compose.web-sync.yml config`
  - `git diff --check`
  - changed-file secret/PII scan
  - artifact guard

### Step 5 - Disabled iPhone CDL Sync Client Shell

- ChatGPT Pro directed the next smallest safe iPhone-side two-way sync foundation: add a disabled-by-default client shell for the backend pull/push API, with no background sync, no SwiftData schema change, no `ModelContainer` change, no PHI data, and no production enablement.
- Added `WebCDLSyncFeature.isEnabled=false` as the local iOS gate.
- Added iOS sync DTOs for pull, push, accepted changes, conflicts, rejections, tombstones, CDL case envelopes, sync metadata, and count-only summaries.
- Added `WebCDLSyncClient` for authenticated JSON `POST /v1/sync/cdl-cases/pull` and `POST /v1/sync/cdl-cases/push` requests. It validates the approved HTTPS production API host, supports explicit test-host injection, trims trailing slashes, rejects redirects, maps HTTP status codes to safe user messages, and does not persist or log bearer tokens.
- Added `WebCDLSyncStateStore` for local cursor, last sync time, last summary, and per-case backend sync-version sidecar state. It stores no tokens.
- Added `WebCDLSyncCoordinator` with `previewSync` and `syncNow`. When disabled, it returns a disabled summary before calling the network client. When enabled in tests, it pulls/pushes through an injected client and prepares metadata-only CDL case projections.
- Pulled backend changes are not applied into SwiftData yet. To avoid skipping unapplied server changes, the coordinator does not advance the stored pull cursor while `pulledChangesPendingApply` is nonzero.
- Added iOS unit tests for URL/host validation, request construction, redirect rejection, missing-token no-network behavior, response parsing, safe HTTP error mapping, state save/load/clear, disabled coordinator no-network behavior, enabled pull/push summary/state behavior, cursor safety, and projection exclusion of attachments, notes, raw OCR, and handoff-only fields.
- Updated web-sync docs to distinguish the disabled iPhone client shell from live sync and to keep web/iPhone parity as a sequenced roadmap.
- PR #80 review follow-up patched the initial P2 issues: nullable contract fields now encode explicit `null`, stored cursors do not advance while push conflicts remain unapplied, and the coordinator caps a single push request to the backend default batch size of `100`.
- A later PR #80 review follow-up patched deeper P1 edge cases: state storage is scoped by backend/account, cursor advancement uses the pull-observed cursor instead of the push high-water cursor, and push-window selection skips rows already synced at their current `updatedAt` before applying the batch cap.
- The latest PR #80 review-hardening pass replaces timestamp-only unchanged detection with sync-projection fingerprints, preserves distinct backend/account identifiers through encoded state keys, accepts nullable backend base sync versions, filters local rows that cannot satisfy the backend contract before push, and advances past accepted own push echoes only after a follow-up pull confirms there are no unrelated backend changes.
- A follow-up patch also emits soft-delete archive changes for previously synced rows that are missing from the full local case set, treats same-case follow-up pulls as pending when their sync version is newer than the accepted echo, and sends per-case `lastSyncedAt` values in outgoing envelopes.
- The final PR #80 review patch gates archive emission on an explicit complete local snapshot and changes the backend sync push path so accepted iPhone upserts use server ordering timestamps for cursor safety while preserving `clientUpdatedAt` for conflict reasoning.
- Local validation passed for web-sync checks:
  - `cd sync-backend && npm ci`
  - `cd sync-backend && npm test`
  - `cd sync-backend && npm run build`
  - `cd sync-backend && npm audit --audit-level=high`
  - `cd web && npm ci`
  - `cd web && npm test`
  - `cd web && npm run build`
  - `cd web && npm audit --audit-level=high`
  - `docker compose -f docker-compose.web-sync.yml config`
  - `git diff --check`
  - changed-file secret/PII scan
  - artifact guard
- Local iOS/Xcode validation could not run on this Windows host (`swift`, `xcodebuild`, and `xcodegen` were not available). iOS compile/test validation must come from GitHub Actions on the PR.

### Step 6 - Pilot iPhone OIDC Token Acquisition

- ChatGPT Pro bridge was unavailable because the Chrome runtime setup timed out after retry, while Chrome/extension/native-host checks passed.
- Proceeded with the next roadmap item already recorded in `docs/web-sync/production-readiness-audit.md`: `feat: add iPhone sync OIDC token acquisition`.
- Added a pilot-oriented Microsoft Entra device-code authenticator for the Clinic Case Manager app registration:
  - requests `openid profile email offline_access api://.../ClinicCaseManager.Access`
  - uses public-client device-code and refresh-token grants only
  - does not use or store client secrets
  - maps provider errors to safe messages without token or claim output
- Added a Keychain-backed OIDC token-session store for access/refresh session data.
- Extended `WebCDLSyncConnectionSettings` to:
  - load saved Entra sessions
  - refresh access tokens before sync when possible
  - keep the manual token field as an advanced pilot fallback
  - clear both manual and Entra session tokens on disconnect
- Updated Settings -> Web Sync with pilot-gated Microsoft sign-in controls.
- Updated manual/foreground sync runners to request a fresh access token through settings before calling the backend.
- Added Swift unit coverage for device-code request construction, pending-then-success polling, refresh grant behavior, safe provider-error mapping, OIDC session persistence, and refresh-before-sync behavior.
- Updated web-sync docs to move native OIDC token acquisition from upcoming blocker to implemented pilot capability while keeping physical-device proof, conflict UX, offline retry, PHI gates, and owner signoff as remaining work.

### Step 7 - Web Doctor Directory Parity

- Proceeded with the next fast parity slice requested by the owner: make the web app more useful as a day-to-day clinic surface, not only a generic case table.
- Added a Doctors route and sidebar item.
- Added a doctor-centric CDL queue page that groups synced cases by provider, shows open/overdue/review counts, and lets staff drill into each doctor's case list.
- Added web test coverage for the Doctors route and provider drill-in behavior.
- Updated web-sync docs to record the Doctors page as a CDL workflow parity slice while keeping broader iPhone/web feature parity as an active roadmap.

### Step 8 - Web Daily Doctor Reports Parity

- Continued the web/iPhone parity push with the iPhone app's daily doctor report workflow as the next safe web slice.
- Added a Reports route and sidebar item.
- Added daily doctor CDL report drafts built from synced case data, with per-doctor/date selection, copy-to-clipboard, text download, and open-case drill-in.
- Added web test coverage for report preview generation and doctor filtering.
- Updated web-sync docs to record report drafts as another CDL workflow parity slice while avoiding automatic email sending.

### Step 9 - Web Receive Case Shortcut

- Added detail-page receive actions for at-CDL cases in the web app.
- Operators/admins can mark an at-CDL case as `completed` with received/completed timestamps or as `rework` with a received timestamp while keeping it open.
- Reuses the existing backend update/conflict path and does not add a new delete, auth, schema, or backend route.
- Added web test coverage proving the receive + close payload updates direction, status, timestamps, base sync version, and web update source.

## Commands And Results

- `git status --short --branch`
  - Result: clean worktree on `codex/autonomous-chatgpt-loop`, based on `origin/main`.
- `git rev-parse HEAD`
  - Result: `276e10acc0f6afb677814841581c568b924305de`
- Read baseline files:
  - `README.md`
  - `project.yml`
  - `.github/workflows/web-sync-ci.yml`
  - `.github/workflows/build-ios-ipa.yml`
  - `.github/workflows/ai-proxy-ci.yml`
  - `sync-backend/package.json`
  - `web/package.json`
  - `ai-proxy/package.json`
  - `sync-backend/src/config.ts`
  - `sync-backend/src/auth/auth.ts`
  - `web/src/config.ts`
  - `web/src/App.tsx`
  - `web/src/auth/oidc.ts`
  - `sync-backend/.env.example`
  - `web/.env.example`
  - `docs/web-sync/phi-pilot-go-no-go.md`
  - `docs/web-sync/production-deployment-checklist.md`
  - `docs/web-sync/production-readiness-audit.md`

### Step 1 Validation Commands

- `cd sync-backend && npm ci`
  - Result: passed; 0 vulnerabilities.
- `cd sync-backend && npm test -- phiProductionGate`
  - Result: passed; 1 test file, 19 tests.
- `cd sync-backend && npm test`
  - Result: passed; 10 test files, 114 tests.
- `cd sync-backend && npm run build`
  - Result: passed.
- `cd sync-backend && npm audit --audit-level=high`
  - Result: passed; 0 vulnerabilities.
- `cd web && npm ci`
  - Result: passed; 0 vulnerabilities.
- `cd web && npm test`
  - Result: passed; 2 test files, 19 tests.
- `cd web && npm run build`
  - Result: passed.
- `cd web && npm audit --audit-level=high`
  - Result: passed; 0 vulnerabilities.
- `docker compose -f docker-compose.web-sync.yml config`
  - Result: passed.
- Local `npm run preflight:phi-production` safe-pass example with an untracked env file
  - Result: `Status: PASS`; safe service names/hostnames only; env file deleted afterward.
- Local `npm run preflight:phi-production` intentional failure with the known prod-rehearsal database
  - Result: `Status: FAIL`; rejected `clinic-case-manager-sync-prod-rehearsal-db`; env file deleted afterward.
- `git diff --check`
  - Result: passed.
- Changed-doc/new-script PII/secret scan
  - Result: passed; no real email, bearer, JWT, credentialed DB URL, or OpenAI key patterns found.
- Web Sync CI-style secret scan, including untracked gate files
  - Result: passed; no obvious secret patterns found.
- Web Sync CI-style artifact guard
  - Result: passed; no generated artifacts tracked and expected artifact paths are ignored.

## Blockers

- 2026-05-28 update: ChatGPT Pro reviewed the local PHI production resource gate implementation and instructed Codex to commit it, open a PR titled `ops: add PHI production resource separation gate`, and wait for CI/review signal.
- 2026-05-28 update: User explicitly approved commit, push, PR creation, merge, and shipping for branch `codex/autonomous-chatgpt-loop`; Codex resumed the GitHub publish path.
- 2026-05-28 update: PR #63 opened at https://github.com/tinatsntx/Clinic-Case-Manager/pull/63 from commit `648cee5e9a61b8263d0435e928c4f7009bfd579e`. Web Sync CI passed on the PR head: `backend`, `web`, `compose-config`, `security-scan`, and `artifact-guard`. No PR comments or reviews were present immediately after CI passed.
- 2026-05-28 update: A fresh Codex review on commit `cd70554b5de4cc431f313fd03d6ab9237f660176` found one P1 and two P2 issues: stale custom API origin could still point at the rehearsal backend, loopback HTTPS origins were accepted, and nested `/foo/auth/callback` paths were accepted. Codex patched the gate to require `PHI_API_ORIGIN_POINTS_TO_PHI_BACKEND=true`, reject localhost/loopback PHI origins, and require exact `/auth/callback`.
- 2026-05-28 update: Follow-up Codex review on commit `dd37b9a8fe09f1c3e1183c7ad9d104f6d96cd7c8` found one additional P2 for IPv4-mapped IPv6 loopback forms such as `::ffff:7f00:1`; Codex patched the loopback predicate and added regression coverage.
- 2026-05-28 update: PR #63 merged into `main` at `08afabedfc5b6f664949ff0b4ae0bdc087ba1833`. ChatGPT Pro's next implementation step is to add a PHI production deployment package: `deploy/render/web-sync-phi-production.yaml`, `docs/web-sync/phi-production-runbook.md`, links from existing go-live docs, and docs tests.
- 2026-05-28 update: PR #64 Codex review found a sequencing P2 where the PHI gate appeared before restore/log evidence and owner evidence review. Codex reordered docs so preflight, smoke, restore proof, log review, and owner evidence review happen before the PHI gate, making the gate the final no-secret GO record before PHI entry.
- 2026-05-28 update: A follow-up PR #64 review noted one remaining circular bullet that listed gate pass as a prerequisite for authorizing the final gate run. Codex removed that prerequisite and clarified that owner evidence review authorizes the gate run, while the gate PASS blocks PHI entry.
- 2026-05-28 update: Latest PR #64 Codex review on commit `fbac99b6d0563e4763b064cd7bf37075c7cb249b` had one P3 test-hardening suggestion only. Codex updated `phiProductionDeploymentDocs.test.ts` so the ordering check first asserts both runbook anchors are present before comparing their order.
- 2026-05-28 update: PR #64 merged into `main` at `7a2c3007bf64385ab22e7691de7e2f100ef5dae0`. ChatGPT Pro's next implementation step is `feat: add iPhone backup import for web sync`: inspect the existing iPhone backup/export format, then add a feature-flagged admin-only backend dry-run/commit import path, a safe web admin import UI, synthetic-only tests/fixtures, and docs. Do not enable iPhone sync, do not change SwiftData schema or `ModelContainer`, and do not commit PHI, real patient data, real backups, tokens, screenshots, or raw logs.
- 2026-05-28 update: PR #65 merged into `main` at `8cc58b83699cde7128909dfffa14b577159fb014`. Prod-rehearsal backend and web were deployed from that SHA. Backend deploys: `dep-d8cbh6v7f7vs73d2qkpg` for first post-merge deploy and `dep-d8cbi7d7vvec73fk447g` for the temporary import-enabled deploy. Web deploy: `dep-d8cbh76l51nc739o2b70`. Migration job `job-d8cbhqek1jcs738ppbv0` ran `node dist/db/migrate.js` and succeeded. Temporary import env vars were set only on the non-PHI prod-rehearsal backend, then `IPHONE_BACKUP_IMPORT_ENABLED` was returned to `false` and redeployed as `dep-d8cbkournols739gt2d0`.
- 2026-05-28 update: Hosted import smoke is blocked before data import. Chrome file upload failed because the Codex Chrome Extension does not have file URL access, and Microsoft device-code automation failed twice with: "Chrome is blocking automation because another extension UI is open on this page. Complete or dismiss that extension UI in Chrome, then ask me to continue." No import commit ran, no synthetic records were created, active cases remained at 0 before the attempt, and the local synthetic fixture file was deleted. Backend `/health` remained green after closing the import window.
- 2026-05-28 update: ChatGPT Pro directed a token-mode admin API smoke as a safe hosted fallback for the blocked Chrome file picker. The non-PHI prod-rehearsal backend was temporarily switched to `AUTH_MODE=token` with `IPHONE_BACKUP_IMPORT_ENABLED=true`, a fresh unprinted token, and a temporary admin actor. Deploy `dep-d8cbpth9rddc73d6pkr0` went live for the import window. The in-memory synthetic two-record `metadata.json` fixture passed dry-run (`recordsFound=2`, `newCases=2`, no commit), commit (two imported active cases, metadata-only import audit per case), idempotent repeat (two unchanged, no duplicates), and admin cleanup (both soft-deleted, active cases returned to `0`). The backend was restored to OIDC/import-disabled state in deploy `dep-d8cbqbkua31s73at1of0`; `SYNC_API_TOKEN` was absent, invalid-token `/v1/me` returned `401`, and a 100-line backend log review had zero token, auth-header, JWT-looking, database URL, synthetic import identifier, patient identifier field, or raw payload field-name hits. Browser file-picker import remains unproven because of Codex Chrome file upload permissions.
- 2026-05-28 update: ChatGPT Pro directed `feat: support direct ccmbackup upload for web import`. Codex confirmed from `Sources/Services/AppBackupService.swift` that `.ccmbackup` is a directory-style package containing root `metadata.json` plus `images/`, not a zip archive. Implementation on branch `codex/ccmbackup-web-import` adds multipart package upload support with `@fastify/multipart`, preserves relative upload paths, extracts only root package `metadata.json`, ignores image files with count-style warnings, rejects missing/ambiguous/nested/traversal metadata paths, preserves legacy JSON import, and updates the admin web import UI to accept a `.ccmbackup` package folder or metadata JSON. Validation passed locally: `cd sync-backend && npm ci`, `npm test -- iphoneBackupImport`, `npm test` (135 tests), `npm run build`, `npm audit --audit-level=high`; `cd web && npm ci`, `npm test -- App`, `npm test` (24 tests), `npm run build`, `npm audit --audit-level=high`; `docker compose -f docker-compose.web-sync.yml config`; `git diff --check`; Web Sync CI-style secret scan; artifact guard.
- 2026-05-28 update: PR #67 backend CI initially failed at `npm ci` because the backend lockfile generated by local npm 11 omitted npm 10-required optional entries. Codex regenerated `sync-backend/package-lock.json` with npm `10.8.2`, confirmed `npx -p npm@10.8.2 npm ci`, then reran backend `npm test`, `npm run build`, `npm audit --audit-level=high`, and `git diff --check` successfully before pushing the CI fix.
- 2026-05-28 update: ChatGPT Pro identified one remaining multipart import P2 after PR #67: aggregate package bytes were checked only after each file part was buffered. PR #67 had already been merged at `43b611722813670e03e9948fc0eaf0fd563c7d64`, so Codex carried the same fix forward on branch `codex/fix-ccmbackup-multipart-size-limit`. The route now streams each multipart file part, tracks cumulative bytes against `IPHONE_BACKUP_IMPORT_MAX_BYTES`, drains/discards the current oversized part, clears retained buffers, and returns safe `file_too_large`/HTTP 413 before the import service runs. Added a regression test for oversized ignored image bytes in a `.ccmbackup` package. Local validation passed: backend `npm ci`, `npm test -- iphoneBackupImport` (16 tests), full backend tests (136 tests), backend build/audit, web `npm ci`, `npm test -- App`, full web tests, web build/audit, compose config, `git diff --check`, secret/PII scan, and artifact guard.
- 2026-05-28 update: PR #68 merged into `main` at `bf92b653b17215e3f918e188aa36dffb97a58da6`. ChatGPT Pro directed a hosted non-PHI browser proof for direct `.ccmbackup` package-folder import. Codex deployed prod-rehearsal backend deploy `dep-d8cctb6rnols739hqkp0` and web deploy `dep-d8cctb6q1p3s73cgmj1g` from that SHA, verified `https://api.cliniccasemanager.app/health`, signed in through `https://www.cliniccasemanager.app`, confirmed admin dashboard and `0` active cases, then temporarily enabled import on the non-PHI backend with deploy `dep-d8cctuernols739hr0d0`. The hosted import page copy and admin navigation rendered correctly, but extension-backed file upload failed with Rendered Chrome error `{"code":-32000,"message":"Not allowed"} / fileChooser.setFiles failed`; browser-side synthetic `File`/`DataTransfer` injection was also unavailable in the extension execution context (`File`, `Blob`, `DataTransfer`, `document.createElement` were unavailable). Codex attempted the allowed direct API fallback, but Microsoft device-code completion required human/browser approval: Chrome automation was blocked by another extension UI on the Microsoft page, and the local token poll timed out with `authorization_pending`. No import commit ran, no synthetic cases were created, and no tokens were written to the repo. Codex restored the backend to `AUTH_MODE=oidc`, `IPHONE_BACKUP_IMPORT_ENABLED=false`, and `OIDC_AUTH_DIAGNOSTICS_ENABLED=false` in deploy `dep-d8cd63v7f7vs73d3vcvg`; backend health is green and local temp fixture/device-code/token files were deleted.
- 2026-05-28 update: ChatGPT Pro directed an owner-runnable import smoke runner so hosted `.ccmbackup` proof does not depend on browser file-picker automation. Codex added `scripts/web-sync-iphone-import-smoke.mjs`, `npm run smoke:iphone-import`, focused Vitest coverage, and docs/runbook updates. Hosted non-PHI proof temporarily used token-mode admin import on deploy `dep-d8cdc16gvqtc7383vgo0`; the first runner cleanup exposed that empty `DELETE` requests must not send `Content-Type: application/json`, so Codex patched the runner and added regression coverage. A fresh synthetic two-record `.ccmbackup` fixture then passed health, dry-run, commit, case-list verification, idempotent re-import, metadata-only audit lookup, cleanup archive, and final active case count `0`. Codex restored the backend to OIDC/import-disabled state in deploy `dep-d8cdeh68bjmc73c24rr0`, removed `SYNC_API_TOKEN`, verified backend health, deleted local token/env/fixture files, and reviewed 100 backend log entries with zero token/auth-header/JWT-looking/database URL/synthetic import identifier/patient identifier/raw payload field-name hits.
- 2026-05-28 update: ChatGPT Pro directed the next backend/web bridge: disabled-by-default one-time iPhone import sessions. Work is on branch `codex/iphone-import-session-bridge`. The implementation adds `IPHONE_IMPORT_SESSION_ENABLED`, TTL/code-byte config, a database-backed `iphone_import_sessions` table, hashed one-time codes, admin create/status/cancel endpoints, unauthenticated upload endpoints using `X-Import-Session-Code`, metadata-only session audit actions, a web admin session panel, and session-mode support in `npm run smoke:iphone-import`. Targeted backend/web tests are passing locally so far; no iPhone runtime files are changed.
- 2026-05-28 update: PR #70 merged into `main` at `8c376074ffe5c5e3c7d5494ae39674ea5598172b`. Hosted non-PHI one-time import session smoke passed after migration deploy `dep-d8ceambbc2fs7382to1g` and temporary import-session deploy `dep-d8ced9e8bjmc73c2pil0`: backend health passed, the runner uploaded a synthetic two-record `.ccmbackup` package through `X-Import-Session-Code`, dry-run and commit each found two new synthetic records, reuse of the same session code returned HTTP `409`, audit metadata covered both records, admin cleanup soft-deleted both records, and final active case count returned to `0`. Final restore deploy `dep-d8ceg7m8bjmc73c2rong` returned Render to `AUTH_MODE=oidc`, `IPHONE_BACKUP_IMPORT_ENABLED=false`, `IPHONE_IMPORT_SESSION_ENABLED=false`, `OIDC_AUTH_DIAGNOSTICS_ENABLED=false`, `RUN_MIGRATIONS_ON_START=false`, `SEED_SYNTHETIC_DATA=false`, `SYNTHETIC_OIDC_IDP_ENABLED=false`, and no `SYNC_API_TOKEN`; backend health and web root returned HTTP `200`. Local token/env/fixture files were deleted, and 100 recent backend log entries had zero token/auth/JWT/database URL/session-code/patient identifier/raw payload pattern hits.
- 2026-05-28 update: ChatGPT Pro directed the next iPhone-side step: add a manual Settings -> Data backup -> Upload backup to web flow. Work is on branch `codex/iphone-upload-backup-to-web`. The implementation should reuse `AppBackupService.exportBackup(in:)`, upload root `metadata.json` to the one-time session dry-run/commit endpoints with `X-Import-Session-Code`, show count-only summaries, clear the code after commit, delete temporary backup packages, and avoid SwiftData schema, `ModelContainer`, background sync, PHI, or code/token logging.
- 2026-05-28 update: PR #72 opened for the iPhone upload flow. Web Sync CI and iOS Tests passed on commit `e24ed3ab17f59b264739bd93b593e6d8c5576ccd`, and the manually triggered `Build iOS IPA (unsigned)` workflow also passed. Codex review then found P1/P2 safety issues before merge: redirects could replay upload bodies to another host, arbitrary approved-looking HTTPS hostnames could still be user-configured, and the commit button stayed enabled after changing session inputs. Codex patched the upload client to use a delegate-backed `URLSession` that rejects redirects, restrict phone-side uploads to the approved production API host `https://api.cliniccasemanager.app`, and clear preview/commit summaries when the backend URL, session ID, or one-time code changes.
- 2026-05-28 update: A fresh PR #72 Codex review on patched commit `98df6cc5bf54ef0e8df32afaa6934000acbd9237` found one additional P1 and two P2s: the iPhone upload still generated a full backup metadata payload with unrelated PHI-bearing entities, staged image attachments before uploading only metadata, and fetched SwiftData from a non-actor-isolated async service. Codex patched the phone upload path to export a metadata-only CDL case payload for web import, exclude patients/notes/tasks/appointments/lab logs/doctor contacts/report logs/assets/images/raw OCR/notes/handoff-only fields, run preview/commit upload service entrypoints on `MainActor`, and keep the temporary export cleanup path.
- 2026-05-28 update: PR #72 merged into `main` at `8bc523473318c39dd39a3d1d42094f619e5a172e`. ChatGPT Pro's next step is `ops: add iPhone web upload device smoke package`: add an owner-run, non-PHI physical iPhone smoke runbook for Settings -> Data backup -> Upload backup to web, document the build/install artifact path and TestFlight/manual-signing limitations, list Render import/session flag enable/restore steps, include web session creation, phone preview/commit, web verification, cleanup/log review, troubleshooting, and a pass/fail evidence template. Keep docs-only unless iPhone UI copy is unclear.
- 2026-05-28 update: PR #73 opened for `ops: add iPhone web upload device smoke package` on branch `codex/iphone-device-upload-smoke-package`. Web Sync CI passed on the initial head, but fresh Codex review found three P2 runbook gaps: explain where to get the session ID, review the full import-window log range rather than only recent logs after redeploy, and search logs for the actual generated upload code value instead of the phrase `session code`. Codex patched the runbook/tests on the same branch.
- 2026-05-28 update: Follow-up PR #73 Codex review found two remaining P2 doc consistency issues: set the log window end timestamp after restored-env redeploy/health/old-code checks, and update `prod-rehearsal-runbook.md` so it does not imply the web panel displays the session ID. Codex patched both docs and extended the docs test.
- 2026-05-28 update: PR #73 merged into `main` at `e57288b1c3b2d8a854c3215f3aa729bb7b24d130`. Codex reported the merge to ChatGPT Pro, but the Pro chat remained in active `Pro thinking` state for an extended period. Following the fallback rule to continue on clear local context, Codex started the smallest safe follow-up: make the web admin import session panel display the session ID directly so physical device smoke no longer depends on DevTools Network.
- 2026-05-28 update: PR #74 (`feat: show iPhone upload session ID`) merged into `main` at `49e0277a186722f4634258714acdf77402ac5ff7`. The prod-rehearsal web service `clinic-case-manager-web-prod-rehearsal` was redeployed as `dep-d8cgqn6k1jcs738tfrm0`, and live checks passed: `https://api.cliniccasemanager.app/health` returned `ok: true`, `https://www.cliniccasemanager.app` returned HTTP 200, live CSP still used `connect-src 'self' https://api.cliniccasemanager.app https://login.microsoftonline.com`, and the live JS bundle contained `Session ID`. A fresh `Build iOS IPA (unsigned)` workflow run `26617231826` passed on SHA `49e0277a186722f4634258714acdf77402ac5ff7`. ChatGPT Pro remained in active `Pro thinking` state, so the next unblocked step is owner/device execution of the non-PHI physical iPhone upload smoke using the now-live session ID panel.
- 2026-05-29 update: ChatGPT Pro responded after Codex waited and reattached through a controlled Chrome view. Its next step is to run and record the first physical iPhone -> web upload smoke through the one-time import session flow. Current clean autonomous worktree is `main` at `4188f8b6e19d90dc53da2217259d6b29ffcb3754` with no open PRs. Hosted checks passed: `https://api.cliniccasemanager.app/health` returned `ok: true`, `https://www.cliniccasemanager.app` returned HTTP 200, invalid-token `/v1/me` returned generic `401 authentication_required`, and an unauthenticated session-upload probe returned `404 not_found`, consistent with import/session flags being disabled. The next proof requires owner participation on a physical iPhone during a short non-PHI import window; Codex should not enable the import/session flags until the owner is ready to immediately run the device smoke.
- 2026-05-29 update: After the owner clarified that the phone now shows `Upload backup to web` but asked whether that is true sync, Codex explained that it is a manual one-time import bridge, not live always-up-to-date sync. ChatGPT Pro directed the next owner-independent implementation: `feat: add iPhone import session handoff helper` on branch `codex/iphone-import-session-handoff-helper`. The work adds web `Copy iPhone Setup` text for the approved API URL/session ID/one-time code/expiration, phone-side `Paste Session Details` parsing and field fill, tests, and runbook updates. This still must not enable background iPhone sync; the next product milestone after the handoff helper should explicitly decide and implement a disabled-by-default real sync path if the owner wants live web parity.
- 2026-05-29 update: The owner clarified the desired milestone is not a manual one-way `Sync Now` bridge, but real two-way iPhone <-> web API sync that keeps the web app up to date. Codex stopped treating the prior manual one-way implementation as the active target and sent a re-scope request to the existing ChatGPT Pro project chat asking for the next smallest safe two-way sync implementation step. No runtime code has been changed on branch `codex/manual-iphone-sync-now` yet.
- 2026-05-29 update: ChatGPT Pro superseded the manual one-way step and selected the next implementation: `feat: add bidirectional CDL case sync API foundation`. Scope is backend-first only: add disabled-by-default `IPHONE_BIDIRECTIONAL_SYNC_ENABLED=false`, max batch/bytes config, `POST /v1/sync/cdl-cases/pull`, `POST /v1/sync/cdl-cases/push`, opaque cursors, changed cases plus tombstones, partial batch accepted/conflict/rejected responses, idempotent retry behavior, soft-delete archive support, metadata-only sync audit events, and docs/tests. Do not add iPhone client/UI integration, background sync, SwiftData schema changes, `ModelContainer` changes, PHI production, or long-lived iPhone credentials in this PR. Codex renamed the local branch to `codex/bidirectional-cdl-sync-api-foundation`.
- 2026-05-29 update: The owner further clarified that the web app should eventually have all the same functionality as the iPhone app. Treat that as the product north star, with the current backend sync foundation as the first safe prerequisite rather than a complete parity implementation.
- 2026-05-29 update: PR #80 merged into `main` at `fabc8c4964369603592b6f159fc916c458dca9dd`. It added the disabled iPhone CDL sync client shell with approved-host API requests, backend/account-scoped sidecar state, no-network disabled behavior, safe cursor advancement, explicit complete-snapshot archive gating, and backend server ordering timestamps for accepted iPhone upserts. Web Sync CI, iOS Tests, local backend/web checks, secret scan, and fresh Codex review passed.
- 2026-05-29 update: Chrome/ChatGPT Pro coordination was unavailable in the exposed browser context after PR #80. Following fallback rules and the owner's two-way sync goal, Codex started the next safe iPhone-side step on branch `codex/ios-sync-connection-controls`: a disabled Settings -> Web Sync connection/control shell that validates the approved API origin, stores a local session token in Keychain, supports pause/disconnect and scoped cursor clearing, and still cannot run live sync while `WebCDLSyncFeature.isEnabled=false`.
- 2026-05-29 update: PR #81 merged into `main` at `222e876e306127cddb4eb42e49efb8b59db72b01`. It added the disabled Settings -> Web Sync control surface, Keychain-backed local token storage, approved API origin validation, account label and pause persistence, pause/resume/disconnect controls, scoped state cleanup on disconnect, and docs updates clarifying that live automated sync still needs native OIDC token acquisition, enabled coordinator wiring, pull-apply behavior, conflict UI, retry/background policy, and owner signoff. A final review-fix commit cleared saved and edited state scopes on disconnect and made the pause toggle persist immediately. GitHub Actions passed: iOS Tests plus Web Sync CI backend, web, compose-config, security-scan, and artifact-guard. Fresh Codex review reported no major issues.
- 2026-05-29 update: With ChatGPT Pro still unavailable through the exposed browser context, Codex continued on the owner's real two-way sync goal with branch `codex/ios-sync-apply-plan`. Scope is still disabled-by-default: add a pure iPhone pulled-change apply planner that classifies server cases/tombstones as insert, update, soft-delete archive, no-op, or conflict before any SwiftData write path exists; integrate the planner into coordinator pending-apply counts; add tests/docs; do not enable sync, write SwiftData, change schema, or touch `ModelContainer`.
- 2026-05-29 update: PR #82 merged into `main` at `14aeacde221958fda0b258c146fa1921ee0930b7` after Web Sync CI, iOS Tests, and fresh Codex review passed. It added the disabled pulled-change apply planner, coordinator pending-apply integration, and tests/docs. A review fix keeps newer tombstones for previously tracked but already-absent local rows pending so a future apply path can clear sidecar sync state before cursor advancement.
- 2026-05-29 update: Chrome/ChatGPT Pro coordination is still unavailable through the exposed browser context (Playwright/Codex browser only lists an isolated `about:blank` tab, while the real Chrome process is not exposed for control). Following fallback rules, Codex started branch `codex/ios-sync-pulled-case-mapper` from main. Scope remains disabled-by-default: add a pure pulled-case mapper for planned insert/update records, preserving iPhone-only notes, attachments, raw OCR, labels, and handoff fields; do not save to SwiftData, enable sync, change schema, or touch `ModelContainer`.
- 2026-05-29 update: PR #83 merged into `main` at `12ce121f7aee7b6c875ac768baf5cbf38f4965ef`. With GitHub Actions available again and ChatGPT Pro still unavailable through exposed Chrome control, Codex started branch `codex/ios-sync-local-apply-service` from main. Scope remains disabled-by-default: add an isolated SwiftData apply service for planned pulled case inserts/updates, update sidecar version/fingerprint state for applied rows, keep tombstones/conflicts pending without cursor advancement, and do not wire live sync, enable sync, change SwiftData schema, touch `ModelContainer`, or hard-delete rows.
- 2026-05-29 update: PR #84 opened for the local apply service. Web Sync CI and iOS Tests passed on the first head. Fresh Codex review found P2 apply-safety issues: updates needed to revalidate the current local row fingerprint before mutating, and batch apply needed to avoid partial SwiftData mutations when later validation fails. Codex patched the service to validate/materialize planned inserts/updates before context mutation, roll back on save errors, skip locally changed rows, leave the pull cursor unchanged, preserve sidecar state, and added regression coverage.
- 2026-05-29 update: PR #84 merged into `main` at `04f62e11a1deac3f41bf094cdb33380c3a0e923c`. With ChatGPT Pro still unavailable through exposed Chrome control, Codex started branch `codex/ios-sync-pull-apply-workflow`. Scope remains disabled-by-default: add an isolated pull-only workflow that fetches server changes, plans them against current SwiftData rows, applies only safe insert/update rows through the local apply service, stores a count-style summary, and still does not push local edits, wire UI/background sync, enable sync, apply tombstones, resolve conflicts, change SwiftData schema, or touch `ModelContainer`.
- 2026-05-29 update: PR #85 opened for the pull-only apply workflow. Web Sync CI and iOS Tests passed on the first head. Fresh Codex review found one P2 cursor-safety edge case where a successful backend pull with no `nextCursor` could clear the stored cursor even though the summary fell back to the old cursor. Codex patched the workflow to coalesce nil `nextCursor` to the stored cursor before local apply persists state and added regression coverage.
- 2026-05-30 update: PR #85 merged into `main` at `6e9f7b1d4af1120bd97d52f81693b3f378d1ec95`. Following the owner's two-way sync goal and the fallback path while Chrome extension tab discovery still hangs, Codex started branch `codex/ios-sync-two-way-workflow`. Scope remains disabled-by-default: add an isolated `WebCDLSyncTwoWayWorkflow` that runs pull-apply before push, skips local pushes while pulled backend work is pending, tightens the push coordinator so its own pre-push pull cannot knowingly push over new pending server work, adds Swift tests, and updates docs. This still does not enable sync, wire UI/background scheduling, add native OIDC, apply tombstones, resolve conflicts, change SwiftData schema, or touch `ModelContainer`.
- 2026-05-30 update: PR #86 opened for the disabled two-way workflow. Web Sync CI passed and iOS Tests passed after cursor-safety fixes, but fresh Codex review found pagination edges: the workflow could push after applying the first pull page while `hasMore=true`, and a post-push follow-up pull containing only accepted own echoes on the first page could report fully synced while more pages remained. Codex patched pull-apply and coordinator summaries so `hasMore=true` counts as pending before push and after accepted-push follow-up pulls, added regression tests, and updated docs to state additional pull pages must drain before push/cursor advancement.
- 2026-05-30 update: PR #86 merged into `main` at `fc289adacfb6bfd9858978aafe591f9436c93426`. Latest validation before merge: local `git diff --check`, `docker compose -f docker-compose.web-sync.yml config`, `cd sync-backend && npm test -- docs`, staged secret-pattern scan, GitHub Web Sync CI backend/web/compose-config/security-scan/artifact-guard, iOS Tests, and fresh Codex review all passed.
- 2026-05-30 update: Chrome tab discovery still timed out twice even though Chrome, the Codex Chrome Extension, and the native host manifest checked out as installed/enabled/correct. Following the fallback rule and the owner's real two-way sync goal, Codex started branch `codex/ios-sync-manual-actions`. Scope: wire Settings -> Web Sync Preview Sync and Sync Now to a manual action runner behind `WebCDLSyncFeature.isEnabled=false`, refuse disabled/paused/missing-account/missing-token states before network client creation, use the two-way workflow for future owner-approved pilot builds, treat the fetched local CDL cases as a complete snapshot so previously synced local deletes emit backend archive pushes, add tests/docs, and do not enable background sync, native OIDC, tombstone apply, conflicts, schema changes, `ModelContainer` changes, PHI, or iPhone sync in production.
- 2026-05-30 update: PR #87 merged into `main` at `db433a54431e3ba08148e64ad0f418c7bbd3b0ba`. Latest validation before merge: local `git diff --check`, `docker compose -f docker-compose.web-sync.yml config`, `cd sync-backend && npm test -- docs`, staged secret-pattern scan, GitHub Web Sync CI backend/web/compose-config/security-scan/artifact-guard, iOS Tests, and fresh Codex review all passed.
- 2026-05-30 update: With Chrome still unavailable, Codex started branch `codex/ios-sync-pilot-feature-flag`. Scope: replace the always-false iPhone sync client gate with an explicit compile-time pilot flag that defaults off in normal builds, add tests/docs so accidental enablement is visible, and do not enable production sync, background sync, PHI, native OIDC, tombstone apply, conflicts, schema changes, or `ModelContainer` changes.
- 2026-05-30 update: PR #88 fresh Codex review found settings tests needed to account for intentional `WEB_CDL_SYNC_PILOT` builds. Codex patched the default-off assertion behind `#if !WEB_CDL_SYNC_PILOT` and split the initial status expectation so normal builds still prove disabled while pilot builds expect the paused enabled shell.
- 2026-05-30 update: PR #88 merged into `main` at `bcc7a5a6c91c72c8b3ca5227c9092d5537e182f6`. Latest validation before merge: local `git diff --check`, `docker compose -f docker-compose.web-sync.yml config`, `cd sync-backend && npm test -- docs`, staged secret-pattern scan, GitHub Web Sync CI backend/web/compose-config/security-scan/artifact-guard, iOS Tests, and fresh Codex review all passed.
- 2026-05-30 update: With Chrome still unavailable, Codex started branch `codex/ios-sync-apply-server-archives`. Scope remains disabled-by-default: apply pulled backend tombstones to local iPhone state only for previously tracked rows that are already absent locally or still match the last synced projection, clear applied tombstones from sidecar tracking so complete-snapshot pushes do not echo server archives back, keep locally edited rows pending, add tests/docs, and do not enable production sync, background sync, PHI, native OIDC, conflict resolution, schema changes, or `ModelContainer` changes.
- 2026-05-30 update: PR #89 review found a remaining archive safety gap: projection fingerprints exclude iPhone-only fields such as notes, labels, attachments, raw OCR, and handoff details. Codex first added an `updatedAt` guard and local-only notes/attachments tests, then superseded that with a clock-independent sidecar fingerprint after follow-up review.
- 2026-05-30 update: A follow-up PR #89 review found that a server update could preserve local-only fields but mask them before a later tombstone. Codex extended local-only change detection to pulled update apply, added a local-only update test, and then moved that detection to the sidecar fingerprint.
- 2026-05-30 update: Another PR #89 review correctly noted that comparing local `updatedAt` to server timestamps can fail under clock skew. Codex replaced the timestamp guard with a sidecar fingerprint for iPhone-only fields, updates that fingerprint on accepted pushes and pulled insert/update apply, clears it on tombstones, and uses it to block pulled updates/archives when local-only notes/labels/attachments/OCR/handoff fields changed.
- 2026-05-30 update: PR #89 review then flagged legacy sidecar rows with no local-only fingerprint. Codex added a backfill path that seeds the current iPhone-only fingerprint, allows empty local-only projections to proceed, and keeps payload-bearing rows pending for future conflict/cleanup UX.
- 2026-05-30 update: PR #89 review also noted that even unchanged local-only payload values cannot be restored from the web API after a server tombstone. Codex tightened archive apply so present rows are deleted only when they have no local-only payload values; rows with notes, labels, attachments, raw OCR, handoff proof, or similar iPhone-only values remain pending for future conflict/cleanup UX.
- 2026-05-30 update: PR #89 review then noted pulled updates do not need to be blocked by local-only edits because `WebCDLSyncLocalCaseMapper.apply` preserves those fields. Codex removed the local-only gate from update apply, kept shared-projection conflict checks for updates, and changed the test to prove notes/attachments survive a server update while the sidecar fingerprint refreshes.
- 2026-05-30 update: After PR #89 merged at `6938b78bcc309bdfa9d62790f2e953f8677a05b7`, the owner noted the Chrome tab is open and available. Codex retried Chrome extension tab discovery twice; Chrome, the Codex Chrome Extension, and the native host manifest checked out as installed/enabled/correct, but `browser.user.openTabs()` still timed out. Following fallback rules and the owner's two-way sync goal, Codex started branch `codex/ios-sync-pending-conflict-visibility`. Scope remains disabled-by-default: add count-only pending reason summaries for manual iPhone sync pilot results, surface why server changes remain pending in Settings, especially server archives blocked by iPhone-only local data, add tests/docs, and do not enable production sync, background sync, PHI, native OIDC, schema changes, or `ModelContainer` changes.
- 2026-05-31 update: PR #90 merged into `main` at `17928f54236bcf4820354d1bdf8d99db738190fe` after Web Sync CI, iOS Tests, and fresh Codex review passed. Chrome extension coordination still timed out even for `agent.browsers.list()`, so Codex continued through fallback on branch `codex/ios-sync-pending-detail-state`. Scope remains disabled-by-default: persist payload-free pending items with stable UUID, operation, reason, and version numbers so a future review/conflict UI can locate local rows without storing patient identifiers or case payload values; add tests/docs; do not enable production sync, background sync, PHI, native OIDC, schema changes, or `ModelContainer` changes.
- 2026-05-31 update: PR #91 merged into `main` at `ad8d45638e288675836f31dc0dad014889677824` after Web Sync CI, iOS Tests, and fresh Codex review passed. Codex continued through fallback on branch `codex/ios-sync-pending-review-status`. Scope remains disabled-by-default: show stored pending review categories in Settings -> Web Sync after app restart using count-only messages, without displaying stable IDs, patient identifiers, or payload values; add docs; do not enable production sync, background sync, PHI, native OIDC, schema changes, or `ModelContainer` changes.
- 2026-05-31 update: PR #92 merged into `main` at `78d4333dc4a651d857305646a30266105cc94557` after Web Sync CI, iOS Tests, and fresh Codex review passed. The owner confirmed the ChatGPT Pro tab is open, but the Codex Chrome Extension bridge still timed out during setup/open-tabs even after opening the selected Chrome profile. Codex continued through fallback on branch `codex/ios-sync-foreground-auto-runner`. Scope remains disabled-by-default: add a pilot-only foreground auto-runner that can invoke the existing two-way workflow on app launch/active only when local sync is unpaused, account/token setup exists, no pending review items exist, and retry/backoff allows it; do not enable normal production sync, suspended/background sync, PHI, native OIDC, schema changes, or `ModelContainer` changes.
- 2026-05-31 update: PR #93 merged into `main` at `30dded959476b424fc28de31953628c15e3fad85` after Web Sync CI and iOS Tests passed. Following the owner's direction to accelerate toward real always-current two-way sync, Codex started branch `codex/ios-sync-auto-run-status`. Scope remains disabled-by-default: persist and display payload-free foreground sync status in Settings so pilot operators can see whether the app last synced, skipped, or failed without storing tokens, patient identifiers, notes, OCR, attachments, or case payload values.
- 2026-05-31 update: PR #94 merged into `main` at `977fc1706937e5812cc3545392e19c9c8b760286` after Web Sync CI and iOS Tests passed. Codex continued directly on branch `codex/ios-sync-background-refresh`. Scope remains disabled-by-default: add a pilot-gated, best-effort iOS background refresh bridge that schedules only after saved sync setup is safe and reuses the existing auto-runner/two-way workflow when iOS grants a refresh window. Normal builds still skip before network work.
- 2026-05-31 update: PR #95 merged into `main` at `de686a6365581b5776e1e5a422a5b5a437ffcbd5` after Web Sync CI and iOS Tests passed. Codex started branch `codex/ios-sync-pilot-build-workflow` so the existing unsigned IPA workflow can produce an owner-approved `WEB_CDL_SYNC_PILOT` artifact via manual `pilot_sync=true` without enabling sync in push-triggered normal builds.
- 2026-05-31 update: PR #96 merged into `main` at `7efb96f6ba98be66fab6ac1044ee8ce52ba2c1b8` after Web Sync CI and a manual branch `pilot_sync=true` IPA workflow run passed and uploaded `unsigned-ipa-pilot-sync`. The automatic main push normal IPA run then failed because Bash `set -u` treated an empty Swift-flags array as unbound when `PILOT_SYNC=false`. Codex started branch `codex/fix-pilot-ipa-default-build` to construct the `xcodebuild` argument list safely for both normal and pilot builds.
- 2026-05-31 update: PR #97 merged into `main` at `c48236e0098e78dc4039a59171bb238589036387` after the normal IPA workflow passed and a manual `pilot_sync=true` IPA workflow passed with `unsigned-ipa-pilot-sync`. Codex then started branch `codex/ios-sync-oidc-token-acquisition` to add pilot-gated native Microsoft Entra device-code sign-in for iPhone sync without enabling sync in normal builds.
- 2026-05-31 update: PR #98 merged into `main` at `4ec2a360ab2cef1afb02ed89a6529cb06b72e972`. It added pilot-gated Settings -> Web Sync Microsoft Entra device-code sign-in, Keychain-backed refreshable OIDC sessions, access-token refresh before manual/foreground sync, docs, and Swift tests. Web Sync CI passed. iOS Tests initially found one test-isolation failure where a memory-token test used the real OIDC Keychain store; Codex patched the test to inject `MemoryWebCDLSyncOIDCSessionStore`, and iOS Tests then passed. Normal builds still keep iPhone sync disabled unless compiled with `WEB_CDL_SYNC_PILOT`.
- 2026-05-31 update: PR #99 merged into `main` at `1730c2547ccf20ffc5e8c5b42753afa752cc5cf5`. It verifies Microsoft Entra pilot sessions against backend `/v1/me` before saving the iPhone sync account scope, fills that scope from the backend-verified actor ID, and keeps the manual token field as an advanced fallback. Web Sync CI and iOS Tests passed on the PR and on main. Normal main IPA passed, and a manual `pilot_sync=true` IPA build also passed with `unsigned-ipa-pilot-sync`. Codex continued on branch `codex/ios-sync-drain-pull-pages` to make pull/apply drain multiple safe server pages in one pilot sync cycle before pushing.
- 2026-05-31 update: PR #104 merged into `main` at `cc707b82dbdaa56a85029a6592609812982dba6b` and standard unsigned IPA builds now include the Web Sync client controls without the old pilot-only workflow split. ChatGPT Pro selected a physical non-PHI iPhone live two-way sync smoke as the next proof. Codex found that `Sync Now` treats the phone's full `CDLCaseLog` set as a complete snapshot, so running it against the non-PHI rehearsal backend from a phone containing real clinic data would be unsafe. Codex started branch `codex/iphone-sync-target-approval` to add explicit per-iPhone/backend target approval before `Sync Now`, foreground auto-sync, or background refresh can push the complete local CDL case snapshot; `Preview Sync` remains available without approval because it counts prepared local changes without pushing local payloads.
- 2026-05-31 update: PR #105 is open for the iPhone sync target approval gate. After Web Sync CI and iOS Tests passed on the approval-scope fixes, fresh Codex review found a P2 because `Sync Now` could request/refresh an OIDC token before failing for missing complete-snapshot approval. Codex patched `WebCDLSyncManualActionRunner` so missing approval is checked before token acquisition and added regression coverage proving the auth token provider and sync client factory are not invoked when approval is absent.
- 2026-05-31 update: Fresh PR #105 review then found a P2 where an already-approved target could not be revoked if unsaved backend/account edits disabled the approval toggle. Codex patched the Settings gate so current approvals can always be changed off while new approvals still require the saved current scope, and added regression coverage for revoking with unsaved scope edits.
- 2026-05-31 update: PR #105 merged into `main` at `3332d098218b3c833a48ed16c1e3a5beede92679`. ChatGPT Pro selected `feat: add synthetic iPhone sync smoke mode` as the next step. Codex started branch `codex/synthetic-iphone-sync-smoke` from that main SHA. Scope: add a manual Settings -> Web Sync smoke action that generates one synthetic CDL sync payload, sends it through the existing backend push/pull API, archives it, and reports count-only results without reading or uploading real local CDL cases. Chrome extension tab discovery still times out, but Computer Use can see the open Chrome window titled `Clinic Case Manager - Web app sync query`; Codex is using the existing ChatGPT Pro instruction and will report back through Chrome/Computer when the implementation is verified.
- 2026-06-01 update: PR #106 merged into `main` at `60977a17380a8e396b07d939605902269d382ed5`, adding Settings -> Web Sync -> `Run Synthetic Sync Smoke`. Local backend/web validation, Web Sync CI, iOS Tests, manual unsigned IPA build, and fresh Codex review passed. ChatGPT Pro selected the physical iPhone synthetic smoke as the next milestone. Codex verified `https://www.cliniccasemanager.app` returned HTTP `200`, `https://api.cliniccasemanager.app/health` returned `ok: true`, and main unsigned IPA run `26733168788` succeeded. The smoke remains not run because it requires owner-assisted physical iPhone action and a time-boxed Render backend flag toggle; Render MCP currently reports no workspace selected, so Codex did not change Render env. Docs are being patched to record this exact blocker without claiming smoke success.
- 2026-06-01 update: PR #107 merged into `main` at `1c959cc693c7b1036a9e920cc9aa93a9a7ce3d22`, recording the owner-assisted physical iPhone synthetic smoke blocker. ChatGPT Pro then selected `feat: apply pulled CDL sync changes on iPhone`. Codex found the pull/apply engine already present and started branch `codex/ios-sync-apply-pulled-cdl-changes` to close a concrete remaining gap: preserve payload-free changed field names on pulled/pushed conflict pending items and show those safe field names in Settings pending review without storing field values, tokens, patient identifiers, notes, OCR, attachments, or case payloads.
- 2026-06-01 update: ChatGPT Pro selected `feat: add iPhone CDL sync change ledger` after PR #108. Codex started branch `codex/ios-sync-change-ledger` to add a payload-free sidecar ledger so manual/automatic iPhone sync scans local CDL rows but pushes only dirty upserts, dirty archives, or explicit retry items after the first accepted sync. Scope remains no SwiftData schema or `ModelContainer` changes, no hard deletes, no PHI, no background service enablement beyond existing gates, and no raw case values/tokens in ledger, logs, or docs.
- 2026-06-01 update: PR #109 merged into `main` at `13013e9b0c436fc1baab11dacfdfda7b03e64d90`. Using Computer Use against the existing ChatGPT Pro project chat, Codex received the next step `feat: add gated foreground CDL auto-sync triggers` and started branch `codex/gated-foreground-cdl-auto-sync`. Scope: add an off-by-default `Foreground Auto-Sync` Settings toggle, mark CDL save/receive/import/archive paths dirty through the payload-free ledger, schedule a debounced foreground-only sync trigger after local changes, keep manual `Sync Now` working when auto-sync is off, gate existing foreground/background auto paths behind the same safety settings, add Swift tests/docs, and still avoid SwiftData schema, `ModelContainer`, PHI, secrets, and hard deletes. Local Windows validation so far: backend `npm ci && npm test && npm run build && npm audit --audit-level=high`, web `npm ci && npm test && npm run build && npm audit --audit-level=high`, Docker Compose config, `git diff --check`, and changed-file secret scan passed. Swift compile/tests require GitHub iOS Actions.
- 2026-06-01 update: PR #110 merged into `main` at `2c3d0b8949a198b6fe1c5599de924ebac0ea61b8`. Using Computer Use against the existing ChatGPT Pro project chat, Codex received the next step `feat: add foreground CDL sync refresh polling` and started branch `codex/foreground-cdl-sync-refresh-polling`. Scope: add a foreground-only pull refresh scheduler controlled by the existing off-by-default `Foreground Auto-Sync` toggle, use the existing pull/apply engine to check for backend CDL changes while the app is active, skip when disabled/paused/unapproved/auth missing/pending review/another sync is running, keep polling pull-only so it does not upload local rows, show payload-free refresh status in Settings, add Swift tests/docs, and still avoid background service behavior, SwiftData schema changes, `ModelContainer`, PHI, secrets, tokens, screenshots, and hard deletes.
- 2026-06-01 update: PR #111 merged into `main` at `27d647c6c98ae8ad3d33eb9c9c56316399d69733`. Using Computer Use against the existing ChatGPT Pro project chat, Codex received the next step `feat: add iPhone CDL sync conflict review` and started branch `codex/ios-sync-conflict-review`. Scope: add a Settings -> Web Sync pending conflict review UI, expose safe case labels/reason/field-name metadata only, support explicit `Use iPhone Version`, `Use Web Version`, and `Leave Unresolved` actions, push only the selected local case/change for local-wins, apply a freshly pulled web case/tombstone for server-wins, keep new conflicts/rejections pending, update count-style summaries/tests/docs, and still avoid background sync, SwiftData schema changes, `ModelContainer`, PHI, secrets, tokens, screenshots, raw payload logging, and hard deletes.
- 2026-06-01 update: Conflict review implementation adds `WebCDLSyncConflictResolutionService`, Settings `Pending Sync Review` rows/actions, no-network `Leave Unresolved`, selected-case local-wins push, freshly pulled server-wins apply, count-style resolution summaries, Swift tests, and docs. Local Windows validation passed: backend `npm ci && npm test && npm run build && npm audit --audit-level=high`, web `npm ci && npm test && npm run build && npm audit --audit-level=high`, `docker compose -f docker-compose.web-sync.yml config`, `git diff --check`, changed-file secret scan, and artifact guard. Swift compile/tests require GitHub iOS Actions.
- 2026-06-01 update: PR #112 merged into `main` at `456206aef7071673e5ac6621c57bad21ff24cda4`. Using Computer Use against the existing ChatGPT Pro project chat, Codex received the next step `feat: add iPhone CDL sync retry queue` and started branch `codex/ios-sync-retry-queue`. Scope: add foreground retry and offline-resilience for the existing iPhone CDL sync ledger, including retry metadata, deterministic retry policy, foreground-only retry scheduler, manual `Retry Pending Changes`, count-only UI state, tests/docs, and no background timers, SwiftData schema changes, `ModelContainer` changes, PHI, token persistence, raw payload logging, or duplicate pushes.
- 2026-06-01 update: Retry queue implementation adds retry metadata to the payload-free ledger, deterministic retry classification/backoff including HTTP 429 rate limits, foreground-only due-retry scheduling from both local-change debounce and active-app refresh polling, Settings retry status plus `Retry Pending Changes`, and Swift tests/docs. Local Windows validation passed: backend `npm ci && npm test && npm run build && npm audit --audit-level=high`, web `npm ci && npm test && npm run build && npm audit --audit-level=high`, `docker compose -f docker-compose.web-sync.yml config`, `git diff --check`, tracked artifact guard, and changed-file secret/PII scan. Swift compile/tests require GitHub iOS Actions.
- 2026-06-01 update: PR #113 merged into `main` at `5e872921c92bbc651aed6799fb337e0d5321add8`. Web Sync CI and iOS Tests passed. Fresh Codex review P1/P2 findings were fixed before merge: due retries now get evaluated by the active-app foreground refresh loop without requiring another edit, and foreground auto-sync skips not-yet-due failed rows without blocking fresh local edits. Using Computer Use against the existing ChatGPT Pro project chat, Codex received the next step `feat: add gated background CDL pull refresh` and started branch `codex/gated-background-cdl-pull-refresh`. Scope: add a separate disabled-by-default `Background Web Refresh` setting, keep iOS background refresh pull-only, schedule/cancel only when saved sign-in/resume/target-approval/pending-review gates pass, never push local iPhone changes while the app is suspended, show payload-free count-only status in Settings, add Swift tests/docs, and still avoid SwiftData schema changes, `ModelContainer` changes, PHI, secrets, screenshots, raw logs, hard deletes, or production iPhone sync enablement.
- 2026-06-01 update: PR #114 merged into `main` at `f717b3018ac5a9fae054193912cb83dd059cf1c4`. Web Sync CI and iOS Tests passed after Codex fixed Swift initializer ordering and a target-approval test expectation. Using Computer Use against the existing ChatGPT Pro project chat, Codex received the next step `feat: add gated background CDL upload retry` and started branch `codex/gated-background-cdl-upload-retry`. Scope: add a separate disabled-by-default `Background Upload Pending Changes` setting that only retries already tracked due ledger changes in an iOS background refresh window; it must never perform first sync, never fetch/scan all local CDL rows, and never infer archives from a complete local snapshot. Current implementation adds a ledger-only push planner, targeted stable-ID local fetches for due upserts, explicit retry archive support only when already ledgered, a background scheduler upload action, Settings toggle/status copy, Swift tests, and docs. Local validation so far: `git diff --check` passed; Swift compile/tests require GitHub iOS Actions.
- Stop if a requested next step requires PHI deployment, real PHI entry, iPhone sync enablement on a phone that may contain real clinic data, production resource cutover approval, destructive database work, credentials, payment approval, or security-sensitive runtime/auth changes without explicit approval.
- 2026-06-01 update: PR #115 merged into `main` at `71e80f957b794bd7925b72c5d1c64bd44601f517`. Using Computer Use against the existing ChatGPT Pro project chat, Codex received the next step `feat: expand CDL sync field parity` and started branch `codex/expand-cdl-sync-field-parity`. Scope: inventory iPhone `CDLCaseLog` fields, add the first safe scalar parity batch end-to-end across iPhone DTO/apply, backend API/database/import, and web detail/create/edit, update tests/docs, and keep attachments, images, raw OCR, notes, labels, handoff proof, reports, audit records, Sheets state, unrelated entities, PHI production, SwiftData schema changes, and `ModelContainer` changes out of scope.
- 2026-06-01 update: PR #116 merged into `main` at `98abcba9b45b8789991503dd7c360921c02ccd86`. Using Computer Use against the existing ChatGPT Pro project chat, Codex received the next step `feat: add web CDL live refresh` and started branch `codex/web-cdl-live-refresh`. Scope: add a web-only read refresh layer for dashboard/list/detail using existing backend read endpoints, pause polling when hidden, refresh on visible/manual action, protect dirty create/edit forms from overwrite, add status UI/tests/docs, and do not change backend writes, iPhone runtime files, WebSockets, PHI production, secrets, or sync enablement.
- 2026-06-01 update: PR #117 merged into `main` at `b06faf96631c06edf312b965181236461a7b94fc`. Using Computer Use against the existing ChatGPT Pro project chat, Codex received the next step `feat: add CDL sync status and activity timeline` and started branch `codex/cdl-sync-status-activity`. Scope: add read-only per-case sync status visibility on iPhone using the existing sidecar state/change ledger, add a web `Sync / Activity` timeline using existing metadata-only audit lookup, add tests/docs, and do not change SwiftData schema, `ModelContainer`, sync mutation behavior, background behavior, PHI production resources, secrets, screenshots, or raw payload logging.
- 2026-06-01 update: PR #118 merged into `main` at `2e8df1fc745ab718cfff9b949a9b2b0a96d9ad5a` after Web Sync CI and iOS Tests passed. Using Computer Use against the existing ChatGPT Pro project chat, Codex received the next visible step `test: add automated CDL bidirectional sync smoke harness` and started branch `codex/automated-cdl-bidirectional-sync-smoke`. Scope: add a non-PHI CI harness that uses the real iPhone two-way workflow with an in-memory synthetic local case and fake backend contract to prove push, web-side pull/apply, concurrent edit conflict recording, backend tombstone archive apply, status/activity summaries, tests/docs, and still no SwiftData schema, `ModelContainer`, PHI, secrets, real tokens, screenshots, raw logs, physical-device claims, or iPhone sync enablement.
- 2026-06-01 update: The automated CDL bidirectional sync smoke harness is present on current `main` from commit `f3292a7`. It exercises the real `WebCDLSyncTwoWayWorkflow` with an in-memory synthetic `CDLCaseLog` and fake backend contract, covering local iPhone push, web update pull/apply, concurrent edit conflict recording, backend tombstone/archive application, per-case sync status, and payload-free activity assertions. Current `main` also includes later direct-main commits `e1a7560` (`fix: clarify iPhone web sync entry points`) and `b300888` (`Tighten in-lab card scan parsing`). Latest GitHub Actions evidence on `b300888`: iOS Tests `26762072608` passed and Build iOS IPA (unsigned) `26762072576` passed; Web Sync CI on `e1a7560` `26761980506` passed. Live prod-rehearsal API health and web root were previously verified through the custom domains, and the iPhone bidirectional backend route remains deployed but gated with `IPHONE_BIDIRECTIONAL_SYNC_ENABLED=false` outside an explicitly approved synthetic smoke window.
- 2026-06-01 update: Committed and pushed direct-to-main handoff refresh `9530610` (`docs: update autonomous handoff status`). Using Computer Use against the existing ChatGPT Pro project chat, Codex reported that the automated harness and Background Upload Pending Changes slices were already complete. ChatGPT Pro then stated that the code milestone for non-PHI two-way sync is complete enough to stop adding more sync infrastructure before real-device proof, and named the next step as owner-assisted physical iPhone non-PHI two-way sync proof. This requires a physical iPhone, the latest app build, only synthetic/non-PHI data, and a short approved backend sync-enable window. Codex cannot complete that alone from the Windows host. Stop condition: do not enable live iPhone bidirectional sync against a phone that may contain real clinic data without explicit owner confirmation that the device/test data set is synthetic-only and that a temporary non-PHI backend sync window is approved.
- 2026-06-01 update: A fresh continuation rechecked the clean `main` worktree and current GitHub runs, then asked the existing ChatGPT Pro project chat whether any owner-independent implementation remained. ChatGPT Pro reaffirmed that the owner-independent non-PHI sync implementation milestone is effectively complete and that the next highest-value step is not more code, but physical iPhone non-PHI live sync proof against the hosted backend. Same stop condition remains active until the owner confirms the physical iPhone data set is synthetic-only or limits the run to the synthetic smoke action, and approves a temporary backend sync-enable window.
- 2026-06-01 update: Owner provided physical iPhone screenshots showing `Microsoft Entra returned an unexpected sign-in response` from Settings -> Web Sync. Codex reproduced the public Microsoft device-code response shape without printing codes or tokens and found Microsoft now returns `verification_uri=https://login.microsoft.com/device`. The iPhone client allowed `microsoft.com`, `www.microsoft.com`, and `login.microsoftonline.com`, but not `login.microsoft.com`, so it rejected a valid sign-in response before saving the local account label. Fixed direct on `main` at `a6fb9a72f3520eb05162362edd22b6085e0bd9f2` by allowing `login.microsoft.com` as an approved Microsoft verification host and adding regression coverage in `WebCDLSyncOIDCDeviceCodeAuthTests`. GitHub Actions passed for that commit: iOS Tests `26765359139` and Build iOS IPA (unsigned) `26765359391`.
- 2026-06-01 update: Owner updated the iPhone app and confirmed Microsoft Entra sign-in now works in Settings -> Web Sync. Codex enabled the non-PHI prod-rehearsal backend iPhone sync gate for a short synthetic smoke window, then diagnosed the first smoke failure as prod-rehearsal database schema drift: the live backend logged `column "digital_case" of relation "cdl_cases" does not exist`. The first one-shot migration deploy failed because older audit constraint migrations were not rerunnable against newer non-PHI audit rows. Codex fixed direct on `main` at `1693493275c5c94a1e84ba7f1199245b765f8480` by making rerunnable audit migrations accept the current audit action set and adding `WebCDLSync` backend regression coverage. Local backend `npm test`, `npm run build`, and `git diff --check` passed. Codex redeployed the backend with `RUN_MIGRATIONS_ON_START=true`, confirmed the CDL scalar parity columns exist, immediately redeployed with `RUN_MIGRATIONS_ON_START=false`, and verified API health. The owner reran the physical iPhone synthetic smoke and it passed: pushed 1, pulled 1, archived 1, conflicts 0, rejected 0, cleanup complete. Codex then closed the temporary backend gate with `IPHONE_BIDIRECTIONAL_SYNC_ENABLED=false`, verified `OIDC_AUTH_DIAGNOSTICS_ENABLED=false`, health `ok`, active cases `0`, recent audit actions included create/iPhone push/pull/archive/soft-delete cleanup, and recent backend logs contained no bearer/auth/token/JWT/database URL patterns.
- 2026-06-01 update: User approved proceeding directly on `main` with no more branches/PRs. Codex provisioned separate clean PHI production Render resources, without entering PHI and without enabling iPhone sync: backend `clinic-case-manager-sync-backend-phi-production` (`srv-d8es4ahkh4rs73ccgldg`), web/static `clinic-case-manager-web-phi-production` (`srv-d8es4b42m8qs7399dp00`), and database `clinic-case-manager-sync-phi-production-db` (`dpg-d8es3142m8qs7399cav0-a`). Backend deploy `dep-d8es4apkh4rs73ccgm70`, web deploy `dep-d8es4bc2m8qs7399dpr0`, and migration job `job-d8es5b1kh4rs73cchkug` completed. Clean-start verification job `job-d8es8ff40ujc73aqrpl0` proved the PHI database starts with `total=0`, `active=0`, and `audit=0`. Production preflight passed with safe hostnames only. Custom domains were moved from non-PHI prod-rehearsal resources to the clean PHI resources: `https://api.cliniccasemanager.app` now points at the PHI backend and `https://www.cliniccasemanager.app` / `https://cliniccasemanager.app` now point at the PHI web/static service. API health and web root returned HTTP `200`; live CSP `connect-src` is exactly `'self' https://api.cliniccasemanager.app https://login.microsoftonline.com`; 100 recent PHI backend logs had zero token/auth-header/JWT/database URL/patient/synthetic/raw-payload pattern hits. Docs were updated and pushed direct to `main` at `8ce500b0010bc2252d505a20d091d7a25be8b499`; Web Sync CI passed on that SHA. Remaining before PHI entry: complete an interactive Entra browser/device-code smoke against the cut-over PHI custom domains and record owner/business GO for BAA/HIPAA/vendor posture, pilot scope, backup/log ownership, rollback owner, and final `preflight:phi-production`.
- 2026-06-01 update: Computer Use against the existing Chrome session verified the cut-over PHI custom-domain web app interactively: `https://www.cliniccasemanager.app` loaded the Clinic Case Manager dashboard, Microsoft Entra session was active, backend status was online, backend `/v1/me` verified `admin`, and open/active cases were `0`. No tokens, screenshots, account identifiers, PHI, or credentialed URLs were committed. Remaining before PHI entry: owner/business GO for BAA/HIPAA/vendor posture, pilot scope, backup/log ownership, rollback owner, and final `preflight:phi-production`.
- 2026-06-01 update: Owner confirmed the physical iPhone Microsoft Entra sign-in works and the synthetic iPhone sync smoke passed with pushed 1, pulled 1, archived 1, conflicts 0, rejected 0, and cleanup complete. Codex then tightened the iPhone background pending-upload path direct on `main`: automatic retry now calls the tracked-pending-only runner instead of broad `Sync Now`, both retry runners require one approved manual or foreground sync baseline before sending background pending changes, Settings labels the feature `Background Upload Pending Changes`, and payload-free background upload status records prepared/accepted/conflict/rejected counts only. Local Windows validation includes `git diff --check`; Swift compile/tests require GitHub iOS Actions.
- 2026-06-01 update: Follow-up direct-main commit `536f36088f35ef7931c67b19ba752c79f7defeef` fixed the new baseline-required error handling in the synthetic smoke runner. Latest GitHub Actions on that SHA passed: `iOS Tests` run `26786314220` and `Build iOS IPA (unsigned)` run `26786314223`; Web Sync CI passed on the preceding background-upload gate commit. Public custom-domain checks also passed: `https://api.cliniccasemanager.app/health` returned `ok: true`, `https://www.cliniccasemanager.app` returned HTTP `200`, and live CSP `connect-src` is exactly `'self' https://api.cliniccasemanager.app https://login.microsoftonline.com`. The Codex Chrome Extension is installed/enabled and the native host manifest is correct, but extension tab discovery timed out three times; continue using the local fallback packet or Computer Use only if the user explicitly wants browser-driven coordination while the extension channel is unhealthy.

## Manual Handoff Packet If Chrome Coordination Remains Blocked

Paste this into the existing Clinic Case Manager ChatGPT Pro project chat:

```text
Act as the product lead, architect, planner, reviewer, and QA strategist for this app. Codex is connected as the autonomous implementation engineer.

Your job is to guide the product app through completion. Give Codex one implementation step at a time. Codex will implement it, test it, report back, and then continue with your next instruction automatically.

Please provide the next single highest-value implementation step using this structure:

1. Goal
2. Why this matters
3. User-facing behavior
4. Files or areas likely involved
5. Functional requirements
6. UX requirements
7. Edge cases
8. Acceptance criteria
9. Verification commands/checks Codex should run
10. What Codex should report back after finishing

Current repository summary from Codex:

- Repo: tinatsntx/Clinic-Case-Manager
- Worktree: <local-codex-worktree>\ccm-autonomous-loop
- Branch: main
- Current SHA: use `git rev-parse HEAD` in the clean `main` worktree for the latest pushed docs refresh commit.
- Original checkout had unrelated dirty changes; Codex is using a separate clean worktree and will not touch them.
- iOS app: SwiftUI + SwiftData under Sources/ and Supporting/, XcodeGen project.yml, iOS 17 target. Local Windows host cannot run Xcode checks.
- Web backend: sync-backend, Node 20, TypeScript, Fastify, Postgres, Zod, jose, Vitest. Scripts include npm test, npm run build, npm audit --audit-level=high, preflight:production, smoke:production, drill:db-restore.
- Web app: web, React 18, TypeScript, Vite, oidc-client-ts, Vitest/testing-library. Scripts include npm test, npm run build, npm audit --audit-level=high.
- AI proxy: ai-proxy, Node 20, native node:test.
- Web Sync CI: backend, web, compose-config, security-scan, artifact-guard.
- Current product state: non-PHI production rehearsal is technically complete, and separate clean PHI production Render resources now exist. Custom domains now point to the clean PHI production stack: https://www.cliniccasemanager.app and https://api.cliniccasemanager.app. OIDC, roles, browser create/edit/archive, CLI smoke, conflict/audit, archive cleanup, isolated restore evidence, log review, active-case cleanup, and physical iPhone synthetic sync smoke are proven with synthetic/non-PHI data.
- Critical safety gate: Do not enter PHI until owner GO, BAA/HIPAA/vendor posture, final pilot scope, backup/log ownership, rollback owner, and final production preflight are recorded. iPhone sync remains gated and must not be enabled for real clinic data without explicit owner approval for the clean PHI production backend/account.
- A root handoff file has been created locally at CHATGPT_CODEX_HANDOFF.md.

Please give Codex the first implementation step.
```
