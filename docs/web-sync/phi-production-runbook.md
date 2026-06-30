# Web Sync PHI Production Runbook

This runbook describes the separate clean PHI production path. It is not a deployment approval by itself.

**Do not enter PHI into the non-PHI prod-rehearsal stack.** The current rehearsal resources and any database that contains synthetic smoke cases, soft-deleted synthetic rows, or rehearsal audit rows must not be reused for PHI.

## Production Resources

Use `deploy/render/web-sync-phi-production.yaml` to prepare separate PHI production resources:

- Backend service: `clinic-case-manager-sync-backend-phi-production`
- Web/static service: `clinic-case-manager-web-phi-production`
- Database: `clinic-case-manager-sync-phi-production-db`

Do not reuse:

- `clinic-case-manager-sync-backend-prod-rehearsal`
- `clinic-case-manager-web-prod-rehearsal`
- `clinic-case-manager-sync-prod-rehearsal-db`
- `clinic-case-manager-sync-backend-synthetic-staging`
- `clinic-case-manager-web-synthetic-staging`
- `clinic-case-manager-sync-synthetic-staging-db`

The PHI production database must start clean or contain only owner-approved pilot seed state. It must not contain synthetic rehearsal cases, synthetic staging cases, or rehearsal audit rows.

## Current PHI Production Cutover Status

As of 2026-06-01 from main `6f51af1a629e66a9371ca46d2bb5eced8891530a`, the separate clean PHI production resources exist and the public custom domains have been moved to them:

- Backend service: `clinic-case-manager-sync-backend-phi-production` (`srv-d8es4ahkh4rs73ccgldg`)
- Backend service origin: `https://clinic-case-manager-sync-backend-phi.onrender.com`
- API custom domain: `https://api.cliniccasemanager.app`
- Web/static service: `clinic-case-manager-web-phi-production` (`srv-d8es4b42m8qs7399dp00`)
- Web service origin: `https://clinic-case-manager-web-phi-production.onrender.com`
- Web custom domain: `https://www.cliniccasemanager.app`
- Apex redirect domain: `https://cliniccasemanager.app`
- Database: `clinic-case-manager-sync-phi-production-db` (`dpg-d8es3142m8qs7399cav0-a`)

As of 2026-06-02, the historical Clinic synthetic staging backend/web/database, non-PHI prod-rehearsal backend/web/database, and isolated prod-rehearsal restore database were deleted from Render workspace `My Workspace` after retaining no-secret evidence. The public custom domains still route to the clean PHI production backend and web services above, and the deleted historical Render origins return HTTP `404`.

As of 2026-06-02, the owner explicitly approved turning on production iPhone two-way sync for the clean PHI backend. Render env `IPHONE_BIDIRECTIONAL_SYNC_ENABLED=true` was set on `clinic-case-manager-sync-backend-phi-production`, triggering backend deploy `dep-d8fe2tf40ujc738h81r0` from main `31620d4f225cfb49ed404a7d09f8ae8bc4883cc7`. The deploy went live, `https://api.cliniccasemanager.app/health` returned HTTP `200` with `ok: true`, `https://www.cliniccasemanager.app` returned HTTP `200`, and unauthenticated iPhone sync `pull`/`push` probes returned HTTP `401 authentication_required` instead of the disabled-route `404`. This enables the backend API gate only; each iPhone still requires Microsoft Entra sign-in, saved connection settings, the phone unpaused, explicit sync target approval, and operator action or enabled foreground/background settings before syncing.

Completed evidence:

- Backend deploy `dep-d8es4apkh4rs73ccgm70` is live.
- Web deploy `dep-d8es4bc2m8qs7399dpr0` is live.
- Migration job `job-d8es5b1kh4rs73cchkug` succeeded.
- Clean-start verification job `job-d8es8ff40ujc73aqrpl0` succeeded and logged `PHI_DB_CLEAN_START_PASS total=0 active=0 audit=0`.
- Production preflight passed with safe hostnames only: `www.cliniccasemanager.app`, `api.cliniccasemanager.app`, and `login.microsoftonline.com`.
- `https://api.cliniccasemanager.app/health` returned HTTP `200`.
- `https://www.cliniccasemanager.app` returned HTTP `200`.
- Live CSP `connect-src` is exactly `'self' https://api.cliniccasemanager.app https://login.microsoftonline.com`; it does not include the old Render backend origin.
- 2026-06-09 live PWA proof passed on `https://www.cliniccasemanager.app`: manifest returned HTTP `200`, service worker was active and controlling after reload, offline navigation loaded the app shell, cache inspection found no `/v1/` or `/auth/` entries, same-origin `/v1/me` and `/auth/callback` were not served by the service worker, and Chrome reported no installability errors.
- Backend log review over 100 recent entries found no token, auth header, JWT-looking value, database URL, patient identifier, synthetic identifier, or raw case payload pattern hits.
- Before the owner-approved iPhone sync go-live, backend env remained safety-gated with `IPHONE_BIDIRECTIONAL_SYNC_ENABLED=false`, `SEED_SYNTHETIC_DATA=false`, `RUN_MIGRATIONS_ON_START=false`, and `OIDC_AUTH_DIAGNOSTICS_ENABLED=false`. As of 2026-06-02, production iPhone two-way sync is intentionally enabled with `IPHONE_BIDIRECTIONAL_SYNC_ENABLED=true`; seed data, automatic migrations, and OIDC diagnostics remain off.
- Interactive Entra custom-domain smoke loaded the Microsoft Entra session on `https://www.cliniccasemanager.app`, loaded the dashboard, verified backend `/v1/me` as `admin`, showed backend status online, and showed `0` open/active cases.

Remaining before PHI entry:

- Confirm BAA/HIPAA/vendor posture, backup ownership, log access/retention owner, support/on-call ownership, one-case limited pilot scope, owner go/no-go packet evidence, final pre-entry packet handoff evidence, pre-entry dry-run rehearsal evidence, rehearsal findings triage evidence, rehearsal findings remediation scope evidence, rehearsal findings remediation verification evidence, unresolved rehearsal findings final entry-blocker reconciliation evidence, final owner PHI-entry go/no-go recertification evidence, limited pilot first-case entry freeze evidence, limited pilot first-case entry release-readiness evidence, limited pilot first-case entry release decision evidence, limited pilot first-case entry release audit evidence, PHI pilot go/no-go owner-decision freshness review evidence, PHI pilot go/no-go post-freshness stop-entry readiness review evidence, rollback owner, and owner GO.
- Run `npm run preflight:phi-production` with the untracked owner-approved gate env file only after the evidence package is reviewed.

Use `docs/caseproof-pilot-readiness-baa-vendor-posture-checklist.md`, `docs/caseproof-pilot-readiness-backup-restore-log-review-checklist.md`, `docs/caseproof-pilot-readiness-role-mfa-matrix-evidence-checklist.md`, `docs/caseproof-pilot-readiness-support-on-call-ownership-evidence-checklist.md`, `docs/caseproof-pilot-readiness-limited-pilot-one-case-scope-evidence-checklist.md`, `docs/caseproof-pilot-readiness-owner-go-no-go-packet-evidence-checklist.md`, `docs/caseproof-pilot-readiness-final-pre-entry-packet-handoff-evidence-checklist.md`, `docs/caseproof-pilot-readiness-pre-entry-dry-run-rehearsal-evidence-checklist.md`, `docs/caseproof-pilot-readiness-rehearsal-findings-triage-evidence-checklist.md`, `docs/caseproof-pilot-readiness-rehearsal-findings-remediation-scope-evidence-checklist.md`, `docs/caseproof-pilot-readiness-rehearsal-findings-remediation-verification-evidence-checklist.md`, `docs/caseproof-pilot-readiness-unresolved-rehearsal-findings-final-entry-blocker-reconciliation-evidence-checklist.md`, `docs/caseproof-pilot-readiness-final-owner-phi-entry-go-no-go-recertification-evidence-checklist.md`, `docs/caseproof-pilot-readiness-limited-pilot-first-case-entry-freeze-evidence-checklist.md`, `docs/caseproof-pilot-readiness-limited-pilot-first-case-entry-release-readiness-evidence-checklist.md`, `docs/caseproof-pilot-readiness-limited-pilot-first-case-entry-release-decision-evidence-checklist.md`, and `docs/caseproof-pilot-readiness-limited-pilot-first-case-entry-release-audit-evidence-checklist.md` as CaseProof-specific planning checklists for the BAA/vendor, backup/restore, log-review, role roster, MFA evidence, support/on-call ownership, one-case limited pilot scope, owner go/no-go packet evidence, final pre-entry packet handoff evidence, pre-entry dry-run rehearsal evidence, rehearsal findings triage evidence, rehearsal findings remediation scope evidence, rehearsal findings remediation verification evidence, unresolved rehearsal findings final entry-blocker reconciliation evidence, final owner PHI-entry go/no-go recertification evidence, limited pilot first-case entry freeze evidence, limited pilot first-case entry release-readiness evidence, limited pilot first-case entry release decision evidence, and limited pilot first-case entry release audit evidence. They are docs/static planning guards only and do not approve PHI entry or pilot start.

Do not enter PHI until the remaining items pass and the owner records GO.

## Required Sequence

1. Provision clean PHI resources from `deploy/render/web-sync-phi-production.yaml`.
2. Configure PHI production env values in Render only.
3. Confirm BAA/HIPAA/vendor posture for Render, Microsoft Entra/Microsoft 365, logs, backups, and any connected processor.
4. Run the production env preflight.
5. Deploy backend and web from the approved main SHA.
6. Smoke test the final PHI production origins.
7. Complete backup/restore proof and backend log review on PHI production resources.
8. Owner reviews the evidence and authorizes the final no-secret gate run.
9. Run the PHI production resource gate as the final `GO` record before PHI entry.
10. Review the limited pilot first-case entry freeze evidence as metadata-only proof.
11. Review the limited pilot first-case entry release-readiness evidence as metadata-only proof.
12. Review the limited pilot first-case entry release decision evidence as metadata-only proof.
13. Review the limited pilot first-case entry release audit evidence as metadata-only proof.
14. Begin the limited web-only PHI pilot only after owner GO, freeze evidence, release-readiness evidence, release decision evidence, and release audit evidence remain current.

The custom domains have been cut over to the clean PHI production services. If distinct PHI production domains are chosen later, update Microsoft Entra, backend CORS, web `VITE_API_BASE_URL`, web `VITE_OIDC_REDIRECT_URI`, and CSP `connect-src` before smoke testing.

## Backend Env

Set these on `clinic-case-manager-sync-backend-phi-production` in Render only:

```text
NODE_ENV=production
AUTH_MODE=oidc
DEV_AUTH_ENABLED=false
SYNTHETIC_OIDC_IDP_ENABLED=false
DATABASE_URL=<Render-managed PHI production DB URL>
CORS_ORIGIN=https://www.cliniccasemanager.app
OIDC_ISSUER=<production Entra issuer>
OIDC_AUDIENCE=<production Entra access-token audience>
OIDC_JWKS_URL=<production Entra JWKS URL>
OIDC_USER_ID_CLAIM=sub
OIDC_EMAIL_CLAIM=preferred_username
OIDC_ROLE_CLAIM=roles
OIDC_MFA_CLAIM=<only if reliable>
OIDC_REQUIRED_MFA_VALUE=<required if OIDC_MFA_CLAIM is set>
OIDC_AUTH_DIAGNOSTICS_ENABLED=false
SEED_SYNTHETIC_DATA=false
RUN_MIGRATIONS_ON_START=false
LAB_WORKLOG_SYNC_ENABLED=false
LAB_WORKLOG_IMPORT_ENABLED=false
LAB_WORKLOG_IMPORT_SESSION_ENABLED=false
LOG_LEVEL=info
```

Use `RUN_MIGRATIONS_ON_START=true` only during an approved first-deploy migration window, after backup/snapshot confirmation, and return it to `false` immediately afterward.

Keep the lab row flags false unless a separate owner-approved lab row window is recorded with `LAB_WORKLOG_OWNER_APPROVED_WINDOW=true`. That approval is not implied by PHI GO, CDL import approval, or iPhone sync approval.

## Web Env

Set these on `clinic-case-manager-web-phi-production` in Render only:

```text
VITE_AUTH_MODE=oidc
VITE_DEV_AUTH_ENABLED=false
VITE_API_BASE_URL=https://api.cliniccasemanager.app
VITE_OIDC_AUTHORITY=<production Entra authority>
VITE_OIDC_CLIENT_ID=<production SPA client ID>
VITE_OIDC_REDIRECT_URI=https://www.cliniccasemanager.app/auth/callback
VITE_OIDC_SCOPE=openid profile email <production API scope>
VITE_OIDC_AUDIENCE=<blank for Entra unless required>
```

The final PHI web CSP `connect-src` must be:

```text
'self' https://api.cliniccasemanager.app https://login.microsoftonline.com
```

Do not leave the Render backend service-origin fallback in CSP for PHI production.

## PHI Resource Gate Env

Create an untracked local `.env.phi-production.local`. Do not commit it.

```text
PHI_PRODUCTION_RESOURCE_CONFIRMATION=true
PHI_OWNER_GO_NO_GO_CONFIRMED=true
PHI_VENDOR_BAA_CONFIRMED=true
PHI_BACKUP_RESTORE_CONFIRMED=true
PHI_LOG_REVIEW_CONFIRMED=true
PHI_DATABASE_CLEAN_START_CONFIRMED=true
PHI_DATABASE_HAS_NO_SYNTHETIC_REHEARSAL_ROWS=true
PHI_DATABASE_HAS_NO_REHEARSAL_AUDIT_ROWS=true
PHI_API_ORIGIN_POINTS_TO_PHI_BACKEND=true
IPHONE_SYNC_ENABLED=false
IPHONE_BIDIRECTIONAL_SYNC_ENABLED=false
LAB_WORKLOG_SYNC_ENABLED=false
LAB_WORKLOG_IMPORT_ENABLED=false
LAB_WORKLOG_IMPORT_SESSION_ENABLED=false
PHI_BACKEND_SERVICE_NAME=clinic-case-manager-sync-backend-phi-production
PHI_WEB_SERVICE_NAME=clinic-case-manager-web-phi-production
PHI_DATABASE_NAME=clinic-case-manager-sync-phi-production-db
PHI_BACKEND_ORIGIN=<PHI backend origin>
PHI_WEB_ORIGIN=https://www.cliniccasemanager.app
PHI_API_ORIGIN=https://api.cliniccasemanager.app
PHI_CORS_ORIGIN=https://www.cliniccasemanager.app
PHI_ENTRA_REDIRECT_URI=https://www.cliniccasemanager.app/auth/callback
AUTH_MODE=oidc
DEV_AUTH_ENABLED=false
SYNTHETIC_OIDC_IDP_ENABLED=false
OIDC_AUTH_DIAGNOSTICS_ENABLED=false
SEED_SYNTHETIC_DATA=false
RUN_MIGRATIONS_ON_START=false
```

Only set `LAB_WORKLOG_OWNER_APPROVED_WINDOW=true` when the owner has separately approved a lab row sync/import window for this exact backend/account/device scope. Do not put PHI, patient identifiers, notes, or case details in the approval variable.

Run this only after production preflight, smoke, restore proof, log review, and owner evidence review are complete:

```powershell
cd sync-backend
npm run preflight:phi-production -- --env-file ..\.env.phi-production.local
```

Expected result before any PHI entry: `Status: PASS`. This final pass is the no-secret record that the owner-approved evidence package is complete.

Do not set `PHI_API_ORIGIN_POINTS_TO_PHI_BACKEND=true` until `https://api.cliniccasemanager.app` is verified to route to `clinic-case-manager-sync-backend-phi-production`.

## Production Preflight, Smoke, Restore, And Logs

Before the final PHI resource gate, run:

```powershell
cd sync-backend
npm run preflight:production -- --env-file ..\.env.phi-production-preflight.local
```

Then run deployed smoke with a local untracked access token. Do not commit tokens or env files.

Required smoke checks:

- Backend `/health` passes.
- Web root passes.
- Microsoft Entra login passes.
- `/v1/me` returns `authMode=oidc`.
- Viewer/operator/admin roles pass, or the owner approves a narrower pilot role scope.
- PWA metadata-only browser proof passes on the production web origin: manifest, service worker, offline app shell, installability metadata, and `/v1/`/`/auth/` service-worker bypass.
- Smoke runner passes.
- Backup/restore proof exists for `clinic-case-manager-sync-phi-production-db`.
- Backend log review passes with no tokens, credentialed URLs, raw case payloads, or patient identifiers.
- Active database starts clean or has only owner-approved pilot seed state.

## Owner GO

Owner should not authorize the final gate run until:

- Separate clean PHI production resources exist.
- BAA/HIPAA/vendor posture is confirmed.
- Production env preflight passes.
- Production smoke passes.
- Restore path is approved and evidenced.
- Log review passes.
- One-case limited pilot scope is written down.
- Owner go/no-go packet evidence is reviewed as metadata-only proof, with no real identifiers, PHI, signatures, raw logs, raw payloads, or credentialed links committed.
- Final pre-entry packet handoff evidence is reviewed as metadata-only proof, with no real identifiers, PHI, signatures, raw logs, raw payloads, production env files, backups, exports, or credentialed links committed.
- Pre-entry dry-run rehearsal evidence is reviewed as metadata-only proof, with no real identifiers, PHI, screenshots, raw logs, raw payloads, production env files, backups, exports, or credentialed links committed.
- Rehearsal findings triage evidence is reviewed as metadata-only proof, with no real identifiers, PHI, screenshots, raw logs, raw payloads, production env files, backups, exports, remediation notes with real identifiers, or credentialed links committed.
- Rehearsal findings remediation scope evidence is reviewed as metadata-only proof, with no real identifiers, PHI, screenshots, raw logs, raw payloads, production env files, backups, exports, tickets, assignments, notifications, closure/archive records, remediation notes with real identifiers, or credentialed links committed.
- Rehearsal findings remediation verification evidence is reviewed as metadata-only proof, with no real identifiers, PHI, screenshots, raw logs, raw payloads, production env files, backups, exports, tickets, assignments, notifications, closure/archive records, remediation notes with real identifiers, verification notes with real identifiers, or credentialed links committed.
- Unresolved rehearsal findings final entry-blocker reconciliation evidence is reviewed as metadata-only proof, with no real identifiers, PHI, screenshots, raw logs, raw payloads, production env files, backups, exports, tickets, assignments, notifications, closure/archive records, remediation notes with real identifiers, verification notes with real identifiers, reconciliation notes with real identifiers, or credentialed links committed.
- Final owner PHI-entry go/no-go recertification evidence is reviewed as metadata-only proof, with no real identifiers, PHI, screenshots, raw logs, raw payloads, production env files, backups, exports, tickets, assignments, notifications, closure/archive records, remediation notes with real identifiers, verification notes with real identifiers, reconciliation notes with real identifiers, recertification notes with real identifiers, or credentialed links committed.
- Limited pilot first-case entry freeze evidence is reviewed as metadata-only proof, with no real identifiers, PHI, screenshots, raw logs, raw payloads, production env files, backups, exports, tickets, assignments, notifications, closure/archive records, first-case entry notes with real identifiers, or credentialed links committed.
- Limited pilot first-case entry release-readiness evidence is reviewed as metadata-only proof, with no real identifiers, PHI, screenshots, raw logs, raw payloads, production env files, backups, exports, tickets, assignments, notifications, closure/archive records, release-readiness notes with real identifiers, first-case entry notes with real identifiers, or credentialed links committed.
- Limited pilot first-case entry release decision evidence is reviewed as metadata-only proof, with no real identifiers, PHI, screenshots, raw logs, raw payloads, production env files, backups, exports, tickets, assignments, notifications, closure/archive records, release decision notes with real identifiers, first-case entry notes with real identifiers, or credentialed links committed.
- Limited pilot first-case entry release audit evidence is reviewed as metadata-only proof, with no real identifiers, PHI, screenshots, raw logs, raw payloads, production env files, backups, exports, tickets, assignments, notifications, closure/archive records, release audit notes with real identifiers, first-case entry notes with real identifiers, or credentialed links committed.
- Limited pilot first-case entry release audit owner-held go/no-go disposition review is reviewed as metadata-only proof, with exact source audit labels, audit disposition labels, current owner GO, current PHI production gate `PASS`, frozen one-case scope, no unresolved entry blocker, no real identifiers, PHI, screenshots, raw logs, raw payloads, production env files, backups, exports, tickets, assignments, notifications, closure/archive records, disposition notes with real identifiers, first-case entry notes with real identifiers, or credentialed links committed.
- PHI pilot go/no-go audit disposition reconciliation is reviewed as metadata-only proof, with exact source audit disposition labels, source release audit labels, current owner GO, current PHI production gate `PASS`, frozen one-case scope, no unresolved entry blocker, no real identifiers, PHI, screenshots, raw logs, raw payloads, production env files, backups, exports, tickets, assignments, notifications, closure/archive records, reconciliation notes with real identifiers, first-case entry notes with real identifiers, or credentialed links committed.
- PHI pilot go/no-go owner-decision freshness review is reviewed as metadata-only proof, with exact source owner decision, final owner recertification, audit disposition reconciliation, current PHI production gate `PASS`, frozen one-case scope, freshness window, no unresolved entry blocker, no real identifiers, PHI, screenshots, raw logs, raw payloads, production env files, backups, exports, tickets, assignments, notifications, closure/archive records, freshness notes with real identifiers, first-case entry notes with real identifiers, or credentialed links committed.
- PHI pilot go/no-go post-freshness stop-entry readiness review is reviewed as metadata-only proof, with exact source owner-decision freshness, audit disposition reconciliation, final owner recertification, current PHI production gate `PASS`, frozen one-case scope, current stop-entry/rollback/resume readiness labels, no unresolved entry blocker, no real identifiers, PHI, screenshots, raw logs, raw payloads, production env files, backups, exports, tickets, assignments, notifications, closure/archive records, stop-entry readiness notes with real identifiers, first-case entry notes with real identifiers, or credentialed links committed.
- PHI pilot go/no-go final owner-held entry-readiness freeze review is reviewed as metadata-only proof, with exact source post-freshness stop-entry readiness, owner-decision freshness, audit disposition reconciliation, final owner recertification, current PHI production gate `PASS`, frozen one-case scope, current stop-entry/rollback/resume readiness labels, final entry-readiness freeze status, no unresolved entry blocker, no real identifiers, PHI, screenshots, raw logs, raw payloads, production env files, backups, exports, tickets, assignments, notifications, closure/archive records, final freeze notes with real identifiers, first-case entry notes with real identifiers, or credentialed links committed.
- PHI pilot go/no-go final owner-held first-case entry preflight lock review is reviewed as metadata-only proof, with exact source final entry-readiness freeze, post-freshness stop-entry readiness, owner-decision freshness, audit disposition reconciliation, final owner recertification, current PHI production gate `PASS`, frozen one-case scope, current stop-entry/rollback/resume readiness labels, first-case entry preflight lock status, no unresolved entry blocker, no real identifiers, PHI, screenshots, raw logs, raw payloads, production env files, backups, exports, tickets, assignments, notifications, closure/archive records, preflight lock notes with real identifiers, first-case entry notes with real identifiers, or credentialed links committed.
- PHI pilot go/no-go final owner-held first-case entry hold-and-release review is reviewed as metadata-only proof, with exact source preflight lock, final entry-readiness freeze, post-freshness stop-entry readiness, owner-decision freshness, audit disposition reconciliation, final owner recertification, current PHI production gate `PASS`, frozen one-case scope, current stop-entry/rollback/resume readiness labels, hold state, release-condition status, hold-and-release posture status, no unresolved entry blocker, no real identifiers, PHI, screenshots, raw logs, raw payloads, production env files, backups, exports, tickets, assignments, notifications, closure/archive records, hold-clearing notes with real identifiers, first-case entry notes with real identifiers, or credentialed links committed.
- PHI pilot go/no-go final owner-held first-case entry release-window observation review is reviewed as metadata-only proof, with exact source hold-and-release, preflight lock, final entry-readiness freeze, post-freshness stop-entry readiness, owner-decision freshness, audit disposition reconciliation, final owner recertification, current PHI production gate `PASS`, frozen one-case scope, current stop-entry/rollback/resume readiness labels, hold state, release-condition status, hold-and-release posture status, release-window observation status, entry-window guard status, first-case entry observation state, no unresolved entry blocker, no real identifiers, PHI, screenshots, raw logs, raw payloads, production env files, backups, exports, tickets, assignments, notifications, closure/archive records, hold-clearing notes with real identifiers, entry-window opening notes with real identifiers, first-case entry notes with real identifiers, or credentialed links committed.
- PHI pilot go/no-go final owner-held first-case entry entry-window no-start hold review is reviewed as metadata-only proof, with exact source release-window observation, hold-and-release, preflight lock, final entry-readiness freeze, post-freshness stop-entry readiness, owner-decision freshness, audit disposition reconciliation, final owner recertification, current PHI production gate `PASS`, frozen one-case scope, current stop-entry/rollback/resume readiness labels, hold state, release-condition status, hold-and-release posture status, release-window observation status, entry-window guard status, entry-window no-start hold status, entry-window opening state, first-case hold clearing state, case-slot release state, first-case entry observation state, no unresolved entry blocker, no real identifiers, PHI, screenshots, raw logs, raw payloads, production env files, backups, exports, tickets, assignments, notifications, closure/archive records, hold-clearing notes with real identifiers, entry-window opening notes with real identifiers, case-slot release notes with real identifiers, first-case entry notes with real identifiers, or credentialed links committed.
- PHI pilot go/no-go final owner-held first-case entry no-start reconciliation review is reviewed as metadata-only proof, with exact source entry-window no-start hold, release-window observation, hold-and-release, preflight lock, final entry-readiness freeze, post-freshness stop-entry readiness, owner-decision freshness, audit disposition reconciliation, final owner recertification, current PHI production gate `PASS`, frozen one-case scope, current stop-entry/rollback/resume readiness labels, hold state, release-condition status, hold-and-release posture status, release-window observation status, entry-window guard status, entry-window no-start hold status, no-start reconciliation status, entry-window opening state, first-case hold clearing state, case-slot release state, first-case entry observation state, no unresolved entry blocker, no real identifiers, PHI, screenshots, raw logs, raw payloads, production env files, backups, exports, tickets, assignments, notifications, closure/archive records, no-start reconciliation notes with real identifiers, hold-clearing notes with real identifiers, entry-window opening notes with real identifiers, case-slot release notes with real identifiers, first-case entry notes with real identifiers, or credentialed links committed.
- PHI pilot go/no-go final owner-held first-case entry no-start evidence handoff review is reviewed as metadata-only proof, with exact source no-start reconciliation, entry-window no-start hold, release-window observation, hold-and-release, preflight lock, final entry-readiness freeze, post-freshness stop-entry readiness, owner-decision freshness, audit disposition reconciliation, final owner recertification, current PHI production gate `PASS`, frozen one-case scope, current stop-entry/rollback/resume readiness labels, hold state, release-condition status, hold-and-release posture status, release-window observation status, entry-window guard status, entry-window no-start hold status, no-start reconciliation status, no-start evidence handoff status, entry-window opening state, first-case hold clearing state, case-slot release state, first-case entry observation state, no unresolved entry blocker, no real identifiers, PHI, screenshots, raw logs, raw payloads, production env files, backups, exports, tickets, assignments, notifications, closure/archive records, no-start evidence handoff packets with real identifiers, no-start reconciliation notes with real identifiers, hold-clearing notes with real identifiers, entry-window opening notes with real identifiers, case-slot release notes with real identifiers, first-case entry notes with real identifiers, or credentialed links committed.
- PHI pilot go/no-go final owner-held first-case entry no-start evidence handoff proof review is reviewed as metadata-only proof, with exact source no-start evidence handoff, no-start reconciliation, entry-window no-start hold, release-window observation, hold-and-release, preflight lock, final entry-readiness freeze, post-freshness stop-entry readiness, owner-decision freshness, audit disposition reconciliation, final owner recertification, current PHI production gate `PASS`, frozen one-case scope, current stop-entry/rollback/resume readiness labels, hold state, release-condition status, hold-and-release posture status, release-window observation status, entry-window guard status, entry-window no-start hold status, no-start reconciliation status, no-start evidence handoff status, no-start evidence handoff proof status, entry-window opening state, first-case hold clearing state, case-slot release state, first-case entry observation state, no unresolved entry blocker, no real identifiers, PHI, screenshots, raw logs, raw payloads, production env files, backups, exports, tickets, assignments, notifications, closure/archive records, no-start evidence handoff proof packets with real identifiers, no-start evidence handoff packets with real identifiers, no-start reconciliation notes with real identifiers, hold-clearing notes with real identifiers, entry-window opening notes with real identifiers, case-slot release notes with real identifiers, first-case entry notes with real identifiers, or credentialed links committed.
- PHI pilot go/no-go final owner-held first-case entry no-start evidence handoff proof custody review is reviewed as metadata-only proof, with exact source no-start evidence handoff proof, no-start evidence handoff, no-start reconciliation, entry-window no-start hold, release-window observation, hold-and-release, preflight lock, final entry-readiness freeze, post-freshness stop-entry readiness, owner-decision freshness, audit disposition reconciliation, final owner recertification, current PHI production gate `PASS`, frozen one-case scope, current stop-entry/rollback/resume readiness labels, hold state, release-condition status, hold-and-release posture status, release-window observation status, entry-window guard status, entry-window no-start hold status, no-start reconciliation status, no-start evidence handoff status, no-start evidence handoff proof status, no-start evidence handoff proof custody status, entry-window opening state, first-case hold clearing state, case-slot release state, first-case entry observation state, no unresolved entry blocker, no real identifiers, PHI, screenshots, raw logs, raw payloads, production env files, backups, exports, tickets, assignments, notifications, closure/archive records, no-start evidence handoff proof custody packets with real identifiers, no-start evidence handoff proof packets with real identifiers, no-start evidence handoff packets with real identifiers, no-start reconciliation notes with real identifiers, hold-clearing notes with real identifiers, entry-window opening notes with real identifiers, case-slot release notes with real identifiers, first-case entry notes with real identifiers, or credentialed links committed.
- PHI pilot go/no-go final owner-held first-case entry no-start evidence handoff proof custody freshness review is reviewed as metadata-only proof, with exact source no-start evidence handoff proof custody, no-start evidence handoff proof, no-start evidence handoff, no-start reconciliation, current owner decision freshness, current PHI production gate `PASS`, frozen one-case scope, no-start evidence handoff proof custody freshness status, entry-window opening state, first-case hold clearing state, case-slot release state, first-case entry observation state, no unresolved entry blocker, no real identifiers, PHI, screenshots, raw logs, raw payloads, production env files, backups, exports, tickets, assignments, notifications, closure/archive records, no-start evidence handoff proof custody freshness packets with real identifiers, no-start evidence handoff proof custody packets with real identifiers, no-start evidence handoff proof packets with real identifiers, hold-clearing notes with real identifiers, entry-window opening notes with real identifiers, case-slot release notes with real identifiers, first-case entry notes with real identifiers, or credentialed links committed.
- PHI pilot go/no-go final owner-held first-case entry no-start evidence handoff proof custody freshness reconciliation review is reviewed as metadata-only proof, with exact source no-start evidence handoff proof custody freshness, no-start evidence handoff proof custody, no-start evidence handoff proof, no-start evidence handoff, no-start reconciliation, current owner decision freshness, current PHI production gate `PASS`, frozen one-case scope, no-start evidence handoff proof custody freshness reconciliation status, no-start evidence handoff proof custody freshness status, entry-window opening state, first-case hold clearing state, case-slot release state, first-case entry observation state, no unresolved entry blocker, no real identifiers, PHI, screenshots, raw logs, raw payloads, production env files, backups, exports, tickets, assignments, notifications, closure/archive records, no-start evidence handoff proof custody freshness reconciliation packets with real identifiers, no-start evidence handoff proof custody freshness packets with real identifiers, no-start evidence handoff proof custody packets with real identifiers, hold-clearing notes with real identifiers, entry-window opening notes with real identifiers, case-slot release notes with real identifiers, first-case entry notes with real identifiers, or credentialed links committed.
- PHI pilot go/no-go final owner-held first-case entry no-start evidence handoff proof custody freshness reconciliation discrepancy review is reviewed as metadata-only proof, with exact source no-start evidence handoff proof custody freshness reconciliation, no-start evidence handoff proof custody freshness, no-start evidence handoff proof custody, no-start evidence handoff proof, no-start evidence handoff, no-start reconciliation, current owner decision freshness, current PHI production gate `PASS`, frozen one-case scope, zero stale/missing/ambiguous/conflicting/out-of-scope/oral-only/PHI-in-repo discrepancy counts, no-start evidence handoff proof custody freshness reconciliation discrepancy status, entry-window opening state, first-case hold clearing state, case-slot release state, first-case entry observation state, no unresolved entry blocker, no real identifiers, PHI, screenshots, raw logs, raw payloads, production env files, backups, exports, tickets, assignments, notifications, closure/archive records, discrepancy packets with real identifiers, no-start evidence handoff proof custody freshness reconciliation packets with real identifiers, hold-clearing notes with real identifiers, entry-window opening notes with real identifiers, case-slot release notes with real identifiers, first-case entry notes with real identifiers, or credentialed links committed.
- PHI pilot go/no-go final owner-held first-case entry no-start evidence handoff proof custody freshness reconciliation discrepancy disposition review is reviewed as metadata-only proof, with exact source no-start evidence handoff proof custody freshness reconciliation discrepancy, no-start evidence handoff proof custody freshness reconciliation, no-start evidence handoff proof custody freshness, no-start evidence handoff proof custody, no-start evidence handoff proof, no-start evidence handoff, no-start reconciliation, current owner decision freshness, current PHI production gate `PASS`, frozen one-case scope, zero stale/missing/ambiguous/conflicting/out-of-scope/oral-only/PHI-in-repo/unresolved/deferred discrepancy disposition counts, no-start evidence handoff proof custody freshness reconciliation discrepancy disposition status, no-start evidence handoff proof custody freshness reconciliation discrepancy status, entry-window opening state, first-case hold clearing state, case-slot release state, first-case entry observation state, no unresolved entry blocker, no real identifiers, PHI, screenshots, raw logs, raw payloads, production env files, backups, exports, tickets, assignments, notifications, closure/archive records, discrepancy disposition packets with real identifiers, discrepancy packets with real identifiers, no-start evidence handoff proof custody freshness reconciliation packets with real identifiers, hold-clearing notes with real identifiers, entry-window opening notes with real identifiers, case-slot release notes with real identifiers, first-case entry notes with real identifiers, or credentialed links committed.
- PHI pilot go/no-go final owner-held first-case entry no-start evidence handoff proof custody freshness reconciliation discrepancy disposition freshness review is reviewed as metadata-only proof, with exact source no-start evidence handoff proof custody freshness reconciliation discrepancy disposition, no-start evidence handoff proof custody freshness reconciliation discrepancy, no-start evidence handoff proof custody freshness reconciliation, no-start evidence handoff proof custody freshness, no-start evidence handoff proof custody, no-start evidence handoff proof, no-start evidence handoff, no-start reconciliation, current owner decision freshness, current PHI production gate `PASS`, frozen one-case scope, zero stale/missing/ambiguous/conflicting/out-of-scope/oral-only/PHI-in-repo/unresolved/deferred discrepancy disposition freshness counts, no-start evidence handoff proof custody freshness reconciliation discrepancy disposition freshness status, no-start evidence handoff proof custody freshness reconciliation discrepancy disposition status, no-start evidence handoff proof custody freshness reconciliation discrepancy status, entry-window opening state, first-case hold clearing state, case-slot release state, first-case entry observation state, no unresolved entry blocker, no real identifiers, PHI, screenshots, raw logs, raw payloads, production env files, backups, exports, tickets, assignments, notifications, closure/archive records, disposition freshness packets with real identifiers, discrepancy disposition packets with real identifiers, discrepancy packets with real identifiers, no-start evidence handoff proof custody freshness reconciliation packets with real identifiers, hold-clearing notes with real identifiers, entry-window opening notes with real identifiers, case-slot release notes with real identifiers, first-case entry notes with real identifiers, or credentialed links committed.
- PHI pilot go/no-go final owner-held first-case entry no-start evidence handoff proof custody freshness reconciliation discrepancy disposition freshness reconciliation review is reviewed as metadata-only proof, with exact source no-start evidence handoff proof custody freshness reconciliation discrepancy disposition freshness, no-start evidence handoff proof custody freshness reconciliation discrepancy disposition, no-start evidence handoff proof custody freshness reconciliation discrepancy, no-start evidence handoff proof custody freshness reconciliation, no-start evidence handoff proof custody freshness, no-start evidence handoff proof custody, no-start evidence handoff proof, no-start evidence handoff, no-start reconciliation, current owner decision freshness, current PHI production gate `PASS`, frozen one-case scope, zero stale/missing/ambiguous/conflicting/out-of-scope/oral-only/PHI-in-repo/unresolved/deferred discrepancy disposition freshness reconciliation counts, no-start evidence handoff proof custody freshness reconciliation discrepancy disposition freshness reconciliation status, no-start evidence handoff proof custody freshness reconciliation discrepancy disposition freshness status, entry-window opening state, first-case hold clearing state, case-slot release state, first-case entry observation state, no unresolved entry blocker, no evidence refresh, no discrepancy resolution, no finding closure, no real identifiers, PHI, screenshots, raw logs, raw payloads, production env files, backups, exports, tickets, assignments, notifications, closure/archive records, disposition freshness reconciliation packets with real identifiers, disposition freshness packets with real identifiers, discrepancy disposition packets with real identifiers, discrepancy packets with real identifiers, no-start evidence handoff proof custody freshness reconciliation packets with real identifiers, hold-clearing notes with real identifiers, entry-window opening notes with real identifiers, case-slot release notes with real identifiers, first-case entry notes with real identifiers, or credentialed links committed.
- PHI pilot go/no-go final owner-held first-case entry no-start evidence handoff proof custody freshness reconciliation discrepancy disposition freshness reconciliation discrepancy review is reviewed as metadata-only proof, with exact source no-start evidence handoff proof custody freshness reconciliation discrepancy disposition freshness reconciliation, no-start evidence handoff proof custody freshness reconciliation discrepancy disposition freshness, no-start evidence handoff proof custody freshness reconciliation discrepancy disposition, no-start evidence handoff proof custody freshness reconciliation discrepancy, no-start evidence handoff proof custody freshness reconciliation, no-start evidence handoff proof custody freshness, no-start evidence handoff proof custody, no-start evidence handoff proof, no-start evidence handoff, no-start reconciliation, current owner decision freshness, current PHI production gate `PASS`, frozen one-case scope, zero stale/missing/ambiguous/conflicting/out-of-scope/oral-only/PHI-in-repo/unresolved/deferred disposition freshness reconciliation discrepancy counts, no-start evidence handoff proof custody freshness reconciliation discrepancy disposition freshness reconciliation discrepancy status, no-start evidence handoff proof custody freshness reconciliation discrepancy disposition freshness reconciliation status, entry-window opening state, first-case hold clearing state, case-slot release state, first-case entry observation state, no unresolved entry blocker, no evidence refresh, no discrepancy resolution, no finding closure, no real identifiers, PHI, screenshots, raw logs, raw payloads, production env files, backups, exports, tickets, assignments, notifications, closure/archive records, disposition freshness reconciliation discrepancy packets with real identifiers, disposition freshness reconciliation packets with real identifiers, disposition freshness packets with real identifiers, discrepancy disposition packets with real identifiers, discrepancy packets with real identifiers, no-start evidence handoff proof custody freshness reconciliation packets with real identifiers, hold-clearing notes with real identifiers, entry-window opening notes with real identifiers, case-slot release notes with real identifiers, first-case entry notes with real identifiers, or credentialed links committed.
- PHI pilot go/no-go final owner-held first-case entry no-start evidence handoff proof custody freshness reconciliation discrepancy disposition freshness reconciliation discrepancy disposition review is reviewed as metadata-only proof, with exact source no-start evidence handoff proof custody freshness reconciliation discrepancy disposition freshness reconciliation discrepancy, no-start evidence handoff proof custody freshness reconciliation discrepancy disposition freshness reconciliation, no-start evidence handoff proof custody freshness reconciliation discrepancy disposition freshness, no-start evidence handoff proof custody freshness reconciliation discrepancy disposition, no-start evidence handoff proof custody freshness reconciliation discrepancy, current owner decision freshness, current PHI production gate `PASS`, frozen one-case scope, zero stale/missing/ambiguous/conflicting/out-of-scope/oral-only/PHI-in-repo/unresolved/deferred disposition freshness reconciliation discrepancy disposition counts, no-start evidence handoff proof custody freshness reconciliation discrepancy disposition freshness reconciliation discrepancy disposition status, no-start evidence handoff proof custody freshness reconciliation discrepancy disposition freshness reconciliation discrepancy status, entry-window opening state, first-case hold clearing state, case-slot release state, first-case entry observation state, no unresolved entry blocker, no evidence refresh, no discrepancy resolution, no finding closure, no real identifiers, PHI, screenshots, raw logs, raw payloads, production env files, backups, exports, tickets, assignments, notifications, closure/archive records, disposition freshness reconciliation discrepancy disposition packets with real identifiers, disposition freshness reconciliation discrepancy packets with real identifiers, disposition freshness reconciliation packets with real identifiers, disposition freshness packets with real identifiers, discrepancy disposition packets with real identifiers, discrepancy packets with real identifiers, no-start evidence handoff proof custody freshness reconciliation packets with real identifiers, hold-clearing notes with real identifiers, entry-window opening notes with real identifiers, case-slot release notes with real identifiers, first-case entry notes with real identifiers, or credentialed links committed.
- PHI pilot go/no-go final owner-held first-case entry no-start evidence handoff proof custody freshness reconciliation discrepancy disposition freshness reconciliation discrepancy disposition freshness review is reviewed as metadata-only proof, with exact source no-start evidence handoff proof custody freshness reconciliation discrepancy disposition freshness reconciliation discrepancy disposition, no-start evidence handoff proof custody freshness reconciliation discrepancy disposition freshness reconciliation discrepancy, current owner decision freshness, current PHI production gate `PASS`, frozen one-case scope, zero stale/missing/ambiguous/conflicting/out-of-scope/oral-only/PHI-in-repo/unresolved/deferred disposition freshness reconciliation discrepancy disposition freshness counts, no-start evidence handoff proof custody freshness reconciliation discrepancy disposition freshness reconciliation discrepancy disposition freshness status, no-start evidence handoff proof custody freshness reconciliation discrepancy disposition freshness reconciliation discrepancy disposition status, entry-window opening state, first-case hold clearing state, case-slot release state, first-case entry observation state, no unresolved entry blocker, no evidence refresh, no discrepancy resolution, no finding closure, no real identifiers, PHI, screenshots, raw logs, raw payloads, production env files, backups, exports, tickets, assignments, notifications, closure/archive records, disposition freshness reconciliation discrepancy disposition freshness packets with real identifiers, disposition freshness reconciliation discrepancy disposition packets with real identifiers, disposition freshness reconciliation discrepancy packets with real identifiers, discrepancy disposition packets with real identifiers, discrepancy packets with real identifiers, no-start evidence handoff proof custody freshness reconciliation packets with real identifiers, hold-clearing notes with real identifiers, entry-window opening notes with real identifiers, case-slot release notes with real identifiers, first-case entry notes with real identifiers, or credentialed links committed.
- PHI pilot go/no-go final owner-held first-case entry no-start evidence handoff proof custody freshness reconciliation discrepancy disposition freshness reconciliation discrepancy disposition freshness final attestation review is reviewed as metadata-only proof, with exact source no-start evidence handoff proof custody freshness reconciliation discrepancy disposition freshness reconciliation discrepancy disposition freshness, no-start evidence handoff proof custody freshness reconciliation discrepancy disposition freshness reconciliation discrepancy disposition, current owner decision freshness, current PHI production gate `PASS`, frozen one-case scope, zero stale/missing/ambiguous/conflicting/out-of-scope/oral-only/PHI-in-repo/unresolved/deferred final attestation discrepancy counts, no-start evidence handoff proof custody freshness reconciliation discrepancy disposition freshness reconciliation discrepancy disposition freshness final attestation status, no-start evidence handoff proof custody freshness reconciliation discrepancy disposition freshness reconciliation discrepancy disposition freshness status, entry-window opening state, first-case hold clearing state, case-slot release state, first-case entry observation state, no unresolved entry blocker, no evidence refresh, no discrepancy resolution, no finding closure, no real identifiers, PHI, screenshots, raw logs, raw payloads, production env files, backups, exports, tickets, assignments, notifications, closure/archive records, final attestation packets with real identifiers, disposition freshness reconciliation discrepancy disposition freshness packets with real identifiers, disposition freshness reconciliation discrepancy disposition packets with real identifiers, discrepancy disposition packets with real identifiers, discrepancy packets with real identifiers, no-start evidence handoff proof custody freshness reconciliation packets with real identifiers, hold-clearing notes with real identifiers, entry-window opening notes with real identifiers, case-slot release notes with real identifiers, first-case entry notes with real identifiers, or credentialed links committed.
- PHI pilot go/no-go final owner-held first-case entry no-start evidence handoff proof custody freshness reconciliation discrepancy disposition freshness reconciliation discrepancy disposition freshness final attestation freshness review is reviewed as metadata-only proof, with exact source final attestation, no-start evidence handoff proof custody freshness reconciliation discrepancy disposition freshness reconciliation discrepancy disposition freshness, current owner decision freshness, current PHI production gate `PASS`, frozen one-case scope, zero stale/missing/ambiguous/conflicting/out-of-scope/oral-only/PHI-in-repo/unresolved/deferred final attestation freshness discrepancy counts, final attestation freshness status, final attestation status, entry-window opening state, first-case hold clearing state, case-slot release state, first-case entry observation state, no unresolved entry blocker, no evidence refresh, no discrepancy resolution, no finding closure, no real identifiers, PHI, screenshots, raw logs, raw payloads, production env files, backups, exports, tickets, assignments, notifications, closure/archive records, final attestation freshness packets with real identifiers, final attestation packets with real identifiers, no-start evidence handoff proof custody freshness reconciliation packets with real identifiers, hold-clearing notes with real identifiers, entry-window opening notes with real identifiers, case-slot release notes with real identifiers, first-case entry notes with real identifiers, or credentialed links committed.
- Rollback owner is named.
- iPhone sync remains disabled with `IPHONE_SYNC_ENABLED=false` and `IPHONE_BIDIRECTIONAL_SYNC_ENABLED=false` unless a separate iOS sync PR and owner approval exist.

After those items are true, set `PHI_OWNER_GO_NO_GO_CONFIRMED=true` in the untracked gate env file and run `npm run preflight:phi-production`. A `Status: PASS` result is the final no-secret GO record. Owner cannot allow PHI entry before that pass is recorded.

## Rollback

If any PHI pilot issue appears:

1. Disable or restrict web access.
2. Remove or restrict Microsoft Entra app assignments.
3. Restore from the approved PHI production database backup if needed.
4. Keep the iPhone local-first workflow as fallback.
5. Stop PHI entry until owner review completes.
