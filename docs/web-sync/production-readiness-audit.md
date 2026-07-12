# Web Sync Production Readiness Audit

Date: 2026-05-26

Audited main SHA: `b4eb6ead7958d107e0ebbc6d6d1d6b12e1f4b72d`

This audit covers the Chrome web app, sync backend, Render templates, Docker Compose local stack, CI, and web-sync documentation. It is an actionable punch list for the next PHI production pilot decision. It is not approval to use the current staging stack with real clinic data.

## Current Staging Status

Current CaseProof synthetic-staging mission boundary (2026-07-12): the exact-stack local/ephemeral-CI rollback capability is proven/published at commit `aaaa621ac72b4c914319bca159299068eeba20a8`; exact-SHA Web Sync CI run `29208999361` passed all six jobs, including `synthetic-staging`. That job passed exact-stack validation/start, OIDC/MFA smoke, validate-then-promote backup, destructive drop/recreate/restore, exact metadata equality, restored-runtime smoke, scoped reset/reseed smoke, fail-closed nonempty log review, and teardown. Final local gates passed: backend 216 files/1,850 tests; web 31 files/458 tests; backend/web builds and both Compose configs; four destructive rollback executions with post-restore smoke, dump-absence checks, and privacy log scans. It is not hosted Render staging, production approval, PHI readiness, or real exchange. M3 remains active; the remaining gaps are separately authorized hosted synthetic staging/browser smoke and hosted monitoring/named support ownership. The Render entries below are historical evidence only.

Render synthetic staging was live and intentionally non-PHI during the earlier rehearsal sequence:

- Backend: `https://clinic-case-manager-sync-backend.onrender.com`
- Web: `https://clinic-case-manager-web-synthetic-staging.onrender.com`
- Backend service: `clinic-case-manager-sync-backend-synthetic-staging` (`srv-d8asr7j7uimc73ckr580`)
- Web service: `clinic-case-manager-web-synthetic-staging` (`srv-d8asr87avr4c73ds81u0`)
- Backend live deploy: `dep-d8auv1e7r5hc73fdldr0`, commit `b4eb6ead7958d107e0ebbc6d6d1d6b12e1f4b72d`
- Web live deploy: `dep-d8autvgg4nts73b9ffog`, commit `b4eb6ead7958d107e0ebbc6d6d1d6b12e1f4b72d`
- Current audit HTTP check: backend `/health` returned `ok: true`; web root returned HTTP `200`.
- Recorded hosted smoke at this SHA: logo loads, OIDC sign-in works, dashboard loads, backend health is green, and no browser console warnings/errors were observed.

2026-06-02 cleanup update: the historical synthetic staging backend, web service, and database were deleted from Render workspace `My Workspace` after retaining no-secret smoke and log-review evidence. These identifiers remain in the audit only as historical evidence. They are not live targets and must not be reused for PHI.

## Production-Like Non-PHI Rehearsal Status

As of PR #46, hosted synthetic staging has passed viewer, operator, admin, conflict, audit, archive/soft-delete, token rotation, old-token rejection, and log-pattern review. The next gate is a separate production-like non-PHI Render rehearsal, not more synthetic staging.

The rehearsal path now uses:

- Render Blueprint: `deploy/render/web-sync-prod-rehearsal.yaml`
- Runbook: `docs/web-sync/prod-rehearsal-runbook.md`
- Backend: `clinic-case-manager-sync-backend-prod-rehearsal`
- Web: `clinic-case-manager-web-prod-rehearsal`
- Database: `clinic-case-manager-sync-prod-rehearsal-db`

The rehearsal must not reuse the synthetic staging database. It must run with `AUTH_MODE=oidc`, `SYNTHETIC_OIDC_IDP_ENABLED=false`, `SEED_SYNTHETIC_DATA=false`, and non-PHI synthetic records only.

2026-05-27 update: separate non-PHI prod-rehearsal Render resources were provisioned under the `Clinic Case Manager` project from main `140651baa9f6984a5e093a638d1eb3c285d6c99f`:

- Backend: `clinic-case-manager-sync-backend-prod-rehearsal` (`srv-d8bjeo6l51nc73db8i3g`), origin `https://clinic-case-manager-sync-backend-prod.onrender.com`
- Web: `clinic-case-manager-web-prod-rehearsal` (`srv-d8bjeot7vvec739tppsg`), origin `https://clinic-case-manager-web-prod-rehearsal.onrender.com`
- Database: `clinic-case-manager-sync-prod-rehearsal-db` (`dpg-d8bjdoi8qa3s73cmr8kg-a`)

2026-06-02 cleanup update: the historical non-PHI prod-rehearsal backend, web service, source database, and isolated restore database were deleted from Render workspace `My Workspace` after retaining the evidence below. The clean PHI production backend, web/static site, PHI database, and optional AI proxy remain. Post-cleanup public checks confirmed `https://api.cliniccasemanager.app/health` returned `ok: true`, `https://www.cliniccasemanager.app` returned HTTP `200`, and the old deleted rehearsal/staging Render origins returned HTTP `404`.

Backend deploy `dep-d8bl63bbc2fs738gb4d0`, cache-cleared web deploy `dep-d8bjvcrbc2fs73eoc0tg`, and one-off migration job `job-d8bjgipo3t8c73cfu8cg` completed successfully. Production preflight passed, backend health returned HTTP `200`, web root returned HTTP `200`, the deployed JS bundle uses the live backend origin, invalid-token and unauthenticated-list checks returned HTTP `401`, and 100 recent backend logs had no token, database URL, patient identifier, or raw case payload pattern hits.

2026-05-27 update: a browser-based Microsoft Entra OIDC callback passed after temporary safe OIDC diagnostics identified `oidc_invalid_audience` and backend `OIDC_AUDIENCE` was corrected to the Entra client/application ID, `bbbe8a8e-e6d9-48ad-ab51-4af8ea006b76`. `/v1/me` verified the signed-in rehearsal user as `admin`, the dashboard loaded, diagnostics were disabled again, and invalid-token `/v1/me` returned only the generic authentication error. At that point, the remaining prod-rehearsal blockers were CLI smoke runner with an untracked access token, viewer/operator role checks, synthetic write/conflict/audit smoke, and remote database restore evidence. This remains non-PHI only and does not approve clinic production use.

2026-05-27 follow-up from main `81b8925625d09facdd93b2c409baa6d70e06c829`: backend and web health checks passed, Render still had `OIDC_AUDIENCE=bbbe8a8e-e6d9-48ad-ab51-4af8ea006b76` and `OIDC_AUTH_DIAGNOSTICS_ENABLED=false`, browser admin create smoke created one synthetic case with audit metadata, and a 100-line backend log review had zero token/PHI pattern hits. At that point, CLI smoke remained blocked because no access token was safely available outside browser session storage and Entra device-code flow required public-client/client-secret configuration. Browser edit/archive cleanup failed, leaving `SYNTHETIC, S9201` in the non-PHI rehearsal database. Local restore dry-run evidence passed, but actual Render restore evidence remained blocked until an isolated restore database or managed snapshot/restore path was approved.

2026-05-28 cleanup follow-up from main `219516564d4b18f745755f4a5494f1493a4fc7dd`: PR #53 added a gated backend-only synthetic admin cleanup helper, Web Sync CI passed, and prod-rehearsal backend deploy `dep-d8c41ni8qa3s73flrtrg` went live from that merge commit. The cleanup dry-run found exactly one active synthetic target, one-off archive job `job-d8c437og4nts7386rqfg` soft-deleted it through the existing service/audit path, and sanitized verification job `job-d8c43pcp3tds73avbv9g` confirmed no active matching case remained. Backend health, web root, OIDC audience, and disabled diagnostics were rechecked. Backend service logs had zero hits for tokens, auth headers, raw JWTs, credentialed database URLs, exact `SYNTHETIC, S9201`, or raw case payload field names. Render job logs also had no tokens, raw JWTs, or credentialed database URLs, though Render echoed the one-off command with the synthetic target expression split across string literals. At that point, CLI smoke remained blocked by lack of a safe local access token path, Azure CLI was not installed, prior Entra device-code flow failed with `AADSTS7000218`, viewer/operator checks still needed temporary test users or safe role assignments, and actual restore proof still needed an isolated restore database or managed snapshot/restore path.

2026-05-28 device-code retry from main `76019f372b4aa9cfb9963643be21231cff02d8de`: backend health, web root, OIDC audience, and disabled diagnostics were rechecked. A raw Microsoft Entra device-code sign-in was approved after `Allow public client flows` was enabled, but two token-exchange attempts still failed with `invalid_client` / `AADSTS7000218`, requiring `client_assertion` or `client_secret`. No access token was returned, transient local device-code files were deleted, and a 100-line backend service log review had zero hits for tokens, auth headers, JWT-looking values, database URLs, exact `SYNTHETIC, S9201`, or raw case payload field names. CLI smoke remains blocked until the Entra app is accepted as a public client for device-code token exchange, likely by adding a Mobile/Desktop public-client platform/redirect or using another approved non-secret local token acquisition path.

2026-05-28 CLI smoke success from main `e91a55413771c23b99de8562a405f37bda18dfee`: after the Entra app registration was updated with Mobile/Desktop public-client redirect URIs, raw device-code access-token acquisition succeeded without a client secret. Safe decoded claims matched issuer `https://login.microsoftonline.com/457a7aa8-c607-4038-b524-feb766f50efe/v2.0`, audience `bbbe8a8e-e6d9-48ad-ab51-4af8ea006b76`, role `admin`, and scope `ClinicCaseManager.Access`. Read-only CLI smoke passed for backend health, web root, `/v1/me`, role, case list, invalid-token rejection, and OIDC header-spoof rejection. Synthetic admin write smoke passed for create/update/stale-write `409 sync_conflict`/audit lookup/archive cleanup after explicit non-PHI write confirmation, and a final read-only smoke showed `0` active cases. Local token/env/device-code files were removed. A 100-line backend service log review had zero hits for tokens, auth headers, JWT-looking values, database URLs, `SYNTHETIC, S9201`, synthetic smoke patient identifiers, patient identifier patterns, or raw case payload field names.

2026-05-28 final blocker follow-up from main `e7de12485482af6982ddb6d5e6464d98e19c2ef1`: backend health and web root passed, Render still had the corrected Entra audience and OIDC diagnostics disabled, and read-only CLI smoke confirmed `0` active cases before browser testing. The browser edit/archive failure was reproduced as a CORS preflight gap: `PUT` was not allowed by `Access-Control-Allow-Methods`. Commit `867bfc2b5420c73ecfcc01dcd169d8cb32a18209` fixed backend CORS for authenticated browser write methods and added regression coverage. Prod-rehearsal backend deploy `dep-d8c52c7avr4c73efpn4g` went live from that commit. Hosted browser UI proof then passed for synthetic create `201`, edit `200`, archive/soft-delete `200`, `0` active cases afterward, `3` audit events, and `0` browser console issues. A 100-line backend service log review again had zero hits for tokens, auth headers, JWT-looking values, database URLs, patient identifier patterns, or raw case payload field names. At that point, viewer/operator proof remained blocked by missing temporary Entra test users or safe role assignments, and actual restore proof remained blocked because no isolated prod-rehearsal restore database or managed snapshot/restore target was provisioned.

2026-05-28 role-proof follow-up from main `35847f3bd6eb90d84f2f36fcea45f7f4d8f1ca9e`: backend health and web root passed, Render still had `OIDC_AUTH_DIAGNOSTICS_ENABLED=false`, and temporary Entra app-role assignments were used to prove viewer and operator behavior with fresh local device-code access tokens. Viewer read-only smoke passed and direct synthetic write/archive attempts returned HTTP `403`. Operator synthetic write smoke passed for create, update, stale-write `409 sync_conflict`, and audit lookup, while direct archive returned HTTP `403`. The account was returned to `admin`; admin cleanup soft-deleted the operator-created synthetic case, active cases returned to `0`, and a 100-line backend log review passed with no token, auth-header, JWT-looking, database URL, patient identifier, or raw payload pattern hits. Local token/env/device-code files were deleted. At that point, actual restore proof remained blocked because no isolated prod-rehearsal restore database or managed snapshot/restore target was provisioned.

2026-05-28 restore-evidence follow-up from main `9dfb2c01fde72fb4037c157f353b5d60f2732410`: PR #58 was merged first, then Render PITR restored source database `clinic-case-manager-sync-prod-rehearsal-db` (`dpg-d8bjdoi8qa3s73cmr8kg-a`) into isolated restore database `clinic-case-manager-sync-prod-rehearsal-restore-db` (`dpg-d8c5t2vavr4c73egndo0-a`) at restore time `2026-05-28T15:10:00Z`. The restore database became available after approximately 2.5 minutes. Render one-off verification jobs compared source and restored data with safe output only: `total=7`, `active=0`, `soft_deleted=7`, sample `stable_id=1a6c97f8-aef0-48dd-b94a-0d5050a29031`, and `audit=18` matched on both sides. The temporary `RESTORE_DRILL_RENDER_API_KEY` env var used by the compare job was deleted and verified absent; diagnostics remained off; backend health stayed green; and post-restore backend/job log review had zero token, auth-header, JWT-looking, database URL, patient identifier, or raw payload pattern hits.

2026-05-28 custom-domain follow-up from main `31a439abb793c3db0ccd0d3bab732ffad2b485be`: Chrome confirmed the working custom web origin as `https://www.cliniccasemanager.app`, with the Microsoft Entra OIDC dashboard loaded as `verified Entra admin-role user`, role `admin`, backend online, and `0` open cases. Backend custom-domain health `https://api.cliniccasemanager.app/health` returned HTTP `200` with `ok: true`. Render env confirmed backend `CORS_ORIGIN=https://www.cliniccasemanager.app`, web `VITE_API_BASE_URL=https://api.cliniccasemanager.app`, and web `VITE_OIDC_REDIRECT_URI=https://www.cliniccasemanager.app/auth/callback`, which is the Entra callback URL used by the working login. At that time, the deployed web CSP still included the backend Render service-origin fallback; that fallback was removed by the later custom-domain cutover follow-up below. Browser CORS preflight from the working `www` origin to `https://api.cliniccasemanager.app/v1/me` returned HTTP `204` with `Access-Control-Allow-Origin=https://www.cliniccasemanager.app` and write methods allowed. The apex `https://cliniccasemanager.app` serves the static app, but backend CORS is pinned to `https://www.cliniccasemanager.app` for this rehearsal.

2026-05-28 custom-domain cutover hardening from main `00858cac7bead0eb610eff59631e8af6faec1434`: `https://www.cliniccasemanager.app` is the canonical OIDC/CORS web origin and `https://api.cliniccasemanager.app` is the backend API origin. The Render Blueprints now remove the backend Render service-origin fallback from web CSP `connect-src`; desired custom-domain CSP is `'self'`, `https://api.cliniccasemanager.app`, and `https://login.microsoftonline.com`. The prod-rehearsal Blueprint also pins `CORS_ORIGIN` and `VITE_OIDC_REDIRECT_URI` to the canonical `www` origin.

2026-05-28 final custom-domain cutover from main `7faec3493dd3cc69e58fa20864dd3bd7982f306c`: PR #61 was merged and `clinic-case-manager-web-prod-rehearsal` was redeployed from the merge commit. Live `https://www.cliniccasemanager.app` returned HTTP `200`; `https://api.cliniccasemanager.app/health` returned `ok: true`; backend CORS preflight from `https://www.cliniccasemanager.app` returned HTTP `204`; the dashboard loaded through Microsoft Entra OIDC with backend-confirmed `admin` role, backend online, and `0` active cases; browser console review found no CSP or CORS warnings/errors. Live CSP `connect-src` was `'self' https://api.cliniccasemanager.app https://login.microsoftonline.com`, with the old Render backend service-origin fallback removed. At that historical point only, the custom domains still routed to the non-PHI prod-rehearsal stack; they were moved to separate clean PHI production resources in the later 2026-06-01 cutover recorded below.

2026-06-01 PHI production cutover from main `6f51af1a629e66a9371ca46d2bb5eced8891530a`: separate clean PHI production resources were provisioned and the public custom domains were moved off non-PHI rehearsal resources. Backend `clinic-case-manager-sync-backend-phi-production` (`srv-d8es4ahkh4rs73ccgldg`) is live at service origin `https://clinic-case-manager-sync-backend-phi.onrender.com` and custom API origin `https://api.cliniccasemanager.app`; web/static `clinic-case-manager-web-phi-production` (`srv-d8es4b42m8qs7399dp00`) is live at service origin `https://clinic-case-manager-web-phi-production.onrender.com` and custom web origin `https://www.cliniccasemanager.app`; database `clinic-case-manager-sync-phi-production-db` (`dpg-d8es3142m8qs7399cav0-a`) is separate from staging and rehearsal. Backend deploy `dep-d8es4apkh4rs73ccgm70`, web deploy `dep-d8es4bc2m8qs7399dpr0`, and migration job `job-d8es5b1kh4rs73cchkug` completed. Clean-start verification job `job-d8es8ff40ujc73aqrpl0` proved `total=0`, `active=0`, and `audit=0`; production preflight passed; `https://api.cliniccasemanager.app/health` and `https://www.cliniccasemanager.app` returned HTTP `200`; live CSP `connect-src` is exactly `'self' https://api.cliniccasemanager.app https://login.microsoftonline.com`; and 100 recent backend logs had no token, auth-header, JWT-looking, database URL, patient identifier, synthetic identifier, or raw payload pattern hits. Follow-up interactive Chrome smoke on the cut-over PHI domains loaded the Microsoft Entra session, dashboard, backend `/v1/me` verified `admin`, backend status was online, and the case list showed `0` open/active cases. Do not enter PHI until owner GO, BAA/HIPAA/vendor posture, backup ownership, pilot scope, and final `preflight:phi-production` pass are recorded.

2026-05-28 iPhone backup import follow-up from main `8cc58b83699cde7128909dfffa14b577159fb014`: PR #65 merged the disabled-by-default admin import bridge. Prod-rehearsal backend deploy `dep-d8cbh6v7f7vs73d2qkpg`, web deploy `dep-d8cbh76l51nc739o2b70`, and migration job `job-d8cbhqek1jcs738ppbv0` completed. Hosted import API smoke used a temporary token-mode admin window with an in-memory synthetic two-record backup fixture: dry-run reported two new records and committed nothing, commit imported two records and produced metadata-only import audit events, repeated import reported both records unchanged with no duplicates, and admin cleanup soft-deleted the imported records. Active cases returned to `0`. The backend was restored to OIDC mode with `IPHONE_BACKUP_IMPORT_ENABLED=false`, no `SYNC_API_TOKEN`, and diagnostics disabled; restore deploy `dep-d8cbqbkua31s73at1of0` went live and invalid-token `/v1/me` returned HTTP `401`. A 100-line backend log review had zero token, auth-header, JWT-looking, database URL, synthetic import identifier, patient identifier field, or raw payload field-name hits. Browser file-picker import smoke remains blocked by Codex Chrome Extension file-upload permissions; the hosted backend API import path is proven for non-PHI synthetic data only.

2026-05-28 repeatable import runner follow-up from main `bf92b653b17215e3f918e188aa36dffb97a58da6`: the new `npm run smoke:iphone-import` runner validates a deployed backend with an untracked temporary token and synthetic `.ccmbackup` fixture. During hosted proof, temporary token-mode admin import deploy `dep-d8cdc16gvqtc7383vgo0` went live. The first cleanup pass exposed an empty-`DELETE` content-type issue in the runner, which was fixed so JSON content type is sent only with JSON bodies. A fresh synthetic two-record fixture then passed health, dry-run, commit, case-list verification, idempotent re-import, metadata-only audit lookup, cleanup archive, and final active case count `0`. Restore deploy `dep-d8cdeh68bjmc73c24rr0` returned the backend to OIDC/import-disabled state with no `SYNC_API_TOKEN`, backend health stayed green, local token/env/fixture files were removed, and a 100-entry backend log review had zero token, auth-header, JWT-looking, database URL, synthetic import identifier, patient identifier field, or raw payload field-name hits.

## Already Working

- Local Docker Compose runs Postgres, backend, and web with synthetic seed data.
- Backend supports health, `/v1/me`, CDL case list/detail/create/update/archive, sync pull/batch, conflict responses, audit lookup, and a disabled-by-default iPhone CDL case bidirectional sync API foundation.
- Backend auth supports `AUTH_MODE=token` for synthetic staging/service bridge use and `AUTH_MODE=oidc` for verified OIDC/JWT auth.
- Production config rejects `DEV_AUTH_ENABLED=true`.
- OIDC mode validates issuer, audience, signature through JWKS, expiration, role claim, and exact MFA claim value when configured.
- Backend roles are enforced server-side: viewer can read, operator can write, admin can archive.
- The non-PHI prod-rehearsal role matrix has live Microsoft Entra evidence: viewer can read but cannot write/archive, operator can write but cannot archive, and admin can archive/soft-delete cleanup records.
- Browser-controlled `X-User-Role` and `X-User-Id` are ignored outside local dev auth.
- Web OIDC mode uses backend `/v1/me` to confirm actor and role before enabling edit/archive UI.
- Web CDL dashboard/list/detail views have a read-only live refresh layer. Signed-in visible tabs poll existing backend read endpoints by default every 30 seconds, manual `Refresh now` remains available, hidden tabs pause polling, visible tabs refresh once on return, failed refreshes keep the existing view, and dirty create/edit forms show an update-available banner instead of being overwritten.
- Per-case sync visibility is now present without adding sync writes or schema changes. The iPhone derives CDL case status from the existing sidecar state/change ledger and shows `Web Sync Status` on case detail plus compact list badges for synced/pending/review states. The web case detail shows `Sync / Activity` using existing metadata-only audit lookup with safe action/source labels, actor role, timestamps, changed field names, sync version, and archive status only.
- The iOS unit suite has an automated non-PHI bidirectional sync contract smoke harness. It runs the real two-way workflow with an in-memory synthetic local case and a fake backend contract to prove local push acceptance, web-side update pull/apply, concurrent edit conflict recording, backend tombstone archive apply, per-case status transitions, and metadata-only activity summaries without requiring a physical iPhone or exposing raw case values.
- The non-PHI prod-rehearsal custom domains were verified for OIDC browser use before cutover. The same public domains now route to the separate clean PHI production services: `https://www.cliniccasemanager.app` for web and `https://api.cliniccasemanager.app` for the backend API.
- The final PHI pilot owner decision package is `docs/web-sync/phi-pilot-go-no-go.md`.
- The clean PHI production package is `docs/web-sync/phi-production-runbook.md` plus `deploy/render/web-sync-phi-production.yaml`; prod-rehearsal evidence remains non-PHI only, and the historical prod-rehearsal Render resources were deleted on 2026-06-02.
- A disabled-by-default iPhone backup import bridge exists for admin-only one-time import of `metadata.json` from `.ccmbackup` packages. The runbook is `docs/web-sync/iphone-backup-import.md`, and the owner-run physical iPhone smoke procedure is `docs/web-sync/iphone-device-upload-smoke.md`. Hosted non-PHI backend API smoke passed for dry-run, commit, idempotency, metadata-only audit, cleanup, and log review with a synthetic fixture. The repeatable CLI proof path is `npm run smoke:iphone-import` with an untracked env file and synthetic `.ccmbackup` fixture. Hosted non-PHI one-time upload session smoke from main `8c376074ffe5c5e3c7d5494ae39674ea5598172b` also passed through `X-Import-Session-Code`: dry-run and commit found two new synthetic records, session-code reuse returned HTTP `409`, audit metadata covered both records, admin cleanup soft-deleted both records, final active case count returned to `0`, final Render state returned to OIDC/import-disabled, and backend log review found no token/auth/JWT/database URL/session-code/patient identifier/raw payload pattern hits. Browser file-picker upload proof remains separate. Physical iPhone device upload proof is the next owner-run smoke. The bridge is not live iPhone sync and remains blocked for real clinic data until PHI production gate, owner go/no-go, backup/restore, log review, and import-window approval are complete.
- An iPhone bidirectional CDL case sync client exists for two-way sync. As of 2026-06-02, the owner approved enabling the clean PHI production backend gate and Render deploy `dep-d8fe2tf40ujc738h81r0` went live with `IPHONE_BIDIRECTIONAL_SYNC_ENABLED=true`. The phone-side Web Sync controls are still paused by default until the operator signs in or saves a session token, `/v1/me` verifies the backend actor, the phone is resumed, and the current iPhone/backend target is explicitly approved. Together the backend/client cover CDL case DTOs for `POST /v1/sync/cdl-cases/pull` and `POST /v1/sync/cdl-cases/push`, approved-host request construction, a Keychain-backed Settings -> Web Sync connection screen with pause/disconnect controls, Microsoft Entra device-code sign-in and refreshable Keychain token sessions, backend `/v1/me` OIDC verification before the local sync account scope is saved, backend/account-scoped local cursor/version/sync-fingerprint/local-only-fingerprint sidecar state, a payload-free local change ledger, sync-projection-based dirty detection and unchanged-row skipping, contract-invalid local-row filtering, one-batch push limiting, explicit local save/receive/import/archive dirty tracking, safe foreground retry metadata for local pending changes, soft-delete archive emission for previously synced rows missing from an explicit complete local snapshot or a tracked local archive, conflict/rejection ledger state that keeps failed rows pending without raw values, pulled-change apply planning for insert/update/archive/no-op/conflict classification, pulled-case insert/update mapping that preserves iPhone-only fields, isolated SwiftData insert/update/archive application with sidecar updates plus pre-archive local-only payload checks that do not rely on client/server clock comparisons, an isolated pull-only apply workflow for server-to-iPhone insert/update/archive proof that drains multiple safe server pages up to a bounded page cap before surfacing additional pages as pending review, an isolated two-way workflow wrapper that runs pull-apply before push, manual Settings preview/sync/retry action wiring that refuses unsafe local states before network client creation, allows `Preview Sync` without target approval because it counts prepared changes without pushing payloads, and requires target approval before `Sync Now` or `Retry Pending Changes` scans fetched local CDL cases and pushes only ledger-prepared upserts/archives/retries, a synthetic sync smoke action that generates `SYNTHETIC, S9701` without reading the real local CDL case list, count-only scanned/prepared/unchanged-not-sent summaries, count-only pending reason summaries for server changes, skipped archives, push conflicts, and pagination, payload-free pending items containing only stable UUID, operation, reason, version numbers, and safe changed field names, a Settings `Pending Sync Review` section that reloads stored conflict rows on open and lets the user explicitly choose `Use iPhone Version`, `Use Web Version`, or `Leave Unresolved`, persisted `Foreground Auto-Sync`, `Background Web Refresh`, and `Background Upload Pending Changes` settings that all default Off, payload-free foreground/background-refresh sync status and retry queue status that store only timing, safe skip/failure text, trigger class, retry count, next retry time, safe retry category, and count-style summaries, a foreground auto-runner that uses the last saved Keychain/UserDefaults connection and skips unless the app is active, foreground auto-sync is enabled, local sync is unpaused, token/account setup exists, target approval exists, pending review is empty, and retry/backoff allows another attempt, a pull-only foreground web-refresh scheduler that checks for backend CDL changes while the app is active and skips when manual/local-change sync is already running, a best-effort iOS background refresh bridge that schedules only after a separate background setting plus the same local safety checks pass, runs the pull-only apply workflow for `Background Web Refresh`, and runs a ledger-only due retry path for `Background Upload Pending Changes` when iOS grants a refresh window, pagination safety that treats unresolved additional pages as pending before push and after accepted push follow-up pulls, cursor safety while conflicts, stale local edits, skipped archives, missing apply targets, or capped additional pages are pending apply, no-push behavior when the pre-push pull finds new pending server work, follow-up pull cursor advancement only when no accepted-echo, unrelated-server-change, or additional-page work remains, backend server ordering timestamps for accepted iPhone upserts, backend role/conflict/soft-delete paths, and metadata-only `iphone_sync_*` audit actions. Background Web Refresh never uploads local iPhone changes. Background Upload Pending Changes can only retry already tracked due ledger entries after one approved manual or foreground sync baseline; it never performs first sync, never scans the complete local CDL case list, and never infers archives from missing local rows. Conflict resolution is whole-case and explicit: local-wins pushes only the selected case/change with the latest known server version, server-wins applies a freshly pulled web case or tombstone locally, and unresolved/newly rejected conflicts stay pending. Retryable failures such as network/server/rate-limited/auth-transient errors stay queued with deterministic foreground-only backoff; non-retryable conflict/rejection/permission/target/payload failures stay pending for review and are not retried blindly. First sync for an approved backend/account can still prepare existing unsynced local rows; later local save/archive paths mark only the touched stable ID dirty, and a later sync with no local edits sends zero local case changes. It is not continuous background service behavior and not web/iPhone feature parity by itself.
- OIDC access tokens are stored in `sessionStorage`; token/dev mode remains separated from OIDC mode.
- Audit events store actor ID, role, action, record ID, source client, timestamp, and changed field names only.
- Backend delete route performs a soft delete through `deletedAt`; no CDL case API hard-delete path was found.
- Seed data and tests use synthetic identifiers only.
- Web Sync CI runs backend tests/build, web tests/build, Docker Compose config, backend/web `npm audit`, web-sync secret scanning, and generated artifact guards on relevant PRs.

## Still Synthetic Only

- The historical synthetic staging services and synthetic OIDC provider path are retained as evidence only; those Render resources were deleted on 2026-06-02.
- Token mode is still available for local development, synthetic staging, and narrow service use. It is not acceptable for routine staff PHI access.
- The web app currently handles only the backend CDL case projection plus approved import surfaces. It does not yet have all iPhone app workflow functionality.
- The iPhone app remains local-first and offline-capable. The iPhone bidirectional sync client is available but paused by default and not connected until an operator signs in, resumes sync on the phone, approves that iPhone/backend sync target, and the approved backend enables the sync API.
- Historical staging service names and docs clearly identify that evidence as synthetic/non-PHI.

## Required Before PHI Production Pilot

### P0

No active P0 requiring an immediate runtime hotfix was found during this audit.

### P0 PHI Resource-Separation Gate

| Gate | Why it blocks PHI pilot | Required action |
| --- | --- | --- |
| Clean PHI production resources exist, but owner GO is still required before PHI entry | The custom domains now route to separate clean PHI production services, the PHI database started with zero rows, and interactive OIDC smoke passed, but PHI entry is a business/compliance decision and must not proceed on technical evidence alone. | Complete owner go/no-go, BAA/HIPAA/vendor posture, role/MFA roster, backup/log ownership, rollback owner, and final `npm run preflight:phi-production -- --env-file <untracked env>` with `Status: PASS` before any PHI pilot case is entered. |

### P1 Blockers

| Blocker | Why it blocks PHI pilot | Required action |
| --- | --- | --- |
| Vendor BAA/HIPAA posture is not confirmed | PHI would leave the iPhone and enter hosting, database, logs, backups, auth, and possibly monitoring systems. | Owner must confirm signed BAA/HIPAA-capable posture for every processor before PHI flows. |
| Owner go/no-go package is not signed | Technical rehearsal is complete, but PHI entry is a business and compliance decision. | Complete `docs/web-sync/phi-pilot-go-no-go.md`, including vendor posture, backup/log ownership, role roster, MFA policy, pilot scope, and owner signature. |
| MFA and staff role mapping are not owner-finalized | Backend can enforce exact MFA/role claims and roles are proven in rehearsal, but the production roster and owner policy still need final approval. | Choose MFA rule, role claim, onboarding/offboarding process, emergency access process, and viewer/operator/admin roster. |
| Static web security headers/CSP need owner PHI-pilot signoff | The non-PHI custom-domain rehearsal proves the custom API origin works with OIDC, CORS, and CSP, and live CSP no longer includes the backend service-origin fallback. PHI production still needs owner signoff before clinic data entry. | Preserve the deployed CSP/security headers and record the final custom-domain smoke in the go/no-go package before PHI. |
| Production logging and log retention are not fully approved | Code redacts common secrets and audit avoids values, but the full Render/log pipeline must be treated as a PHI processor. | Review request/app/build logs, log drains, retention, access controls, and alerting. Confirm no request bodies, tokens, OCR, notes, attachments, database URLs, or patient identifiers are logged. |
| Production Render env is not frozen | Incorrect mode/env values could start token auth, seed synthetic data, open wrong CORS, or auto-run migrations. | Run the PHI production preflight against the final untracked env file and require a `PASS` result before any PHI pilot. |
| iPhone backup import is disabled and not owner-approved for PHI | The import bridge can bring existing iPhone CDL cases into the web backend, but real backup metadata is PHI-bearing and the target database must be clean PHI production. | Follow `docs/web-sync/iphone-backup-import.md`, enable `IPHONE_BACKUP_IMPORT_ENABLED` only during an approved import window, keep `IPHONE_SYNC_ENABLED=false`, review dry-run counts, verify metadata-only audit events, review logs, and disable the flag after import. |
| Lab row sync/import is disabled and not owner-approved for PHI | Row-level `LabWorkLog` data can include doctor/patient context and timing details; accidental lab flag enablement must not piggyback on CDL import or iPhone sync approval. | Keep `LAB_WORKLOG_SYNC_ENABLED=false`, `LAB_WORKLOG_IMPORT_ENABLED=false`, and `LAB_WORKLOG_IMPORT_SESSION_ENABLED=false` unless a separate lab row window is recorded with `LAB_WORKLOG_OWNER_APPROVED_WINDOW=true` for the exact backend/account/device scope. |

### P2 Hardening

| Item | Risk | Recommended action |
| --- | --- | --- |
| Web Sync CI security gates are new | Newly added audit, secret-scan, and artifact-guard checks need to stay required and tuned as the stack grows. | Keep Web Sync CI required for web-sync PRs and tune scanner allowlists only when false positives are documented. |
| Render public ingress is `0.0.0.0/0` | Public access is expected for web/backend, but PHI pilot may require tighter access or a gateway. | Decide whether production should use an access gateway, IP allow list, private networking, or WAF-style controls. |
| Database TLS/backups/PITR need explicit production proof | Code supports `PGSSLMODE=require`, but production transport, at-rest encryption, backups, and restore are owner/vendor posture items. | Document and test DB TLS, encryption at rest, backup schedule, PITR availability, RPO/RTO, and restore ownership. |
| Render template has `RUN_MIGRATIONS_ON_START=true` | This is convenient for first deploy but risky if left automatic once PHI exists. | Use manual migration approval for PHI production or explicitly document when auto-migrations are allowed. |
| Audit endpoint is viewer-readable | Audit metadata does not include PHI values, but actor IDs and changed field names may still be sensitive. | Decide whether audit lookup should remain viewer-readable or move to operator/admin for PHI production. |
| Conflict responses include full server and attempted records | Authenticated operators need this to resolve stale writes, but it includes patient identifiers. | Confirm conflict payloads are not logged and are acceptable for authorized staff only. |
| Synthetic OIDC route exists in production code | It is gated by env and marked synthetic, but it should never be enabled in PHI production. | Keep the production preflight in the release gate; it fails if PHI production env enables synthetic OIDC. |
| iPhone backup import endpoint exists in production code | It is gated by env and admin role or one-time session code, but should not be exposed outside an approved local/synthetic or PHI import window. | Keep `IPHONE_BACKUP_IMPORT_ENABLED=false` and `IPHONE_IMPORT_SESSION_ENABLED=false` by default, require owner import approval, and turn both flags off after use. |
| Manual iPhone upload screen exists | The phone can send a metadata-only CDL case export to the web backend during an approved one-time session, so operators need a clear import-window process and physical-device smoke proof. As of 2026-05-29, the physical iPhone smoke is still pending owner/device availability while hosted baseline checks pass and import/session flags remain disabled. | Use only Settings -> Data backup -> Upload backup to web during an approved import window. Follow `docs/web-sync/iphone-device-upload-smoke.md` for the non-PHI owner-run device proof. Keep the code one-time and unpersisted, preview counts before commit, and confirm the backend flags are disabled after the window. |
| Bidirectional sync API foundation exists | The backend can now expose iPhone pull/push endpoints if explicitly enabled, so an accidental backend flag flip could invite phone-sync behavior. | Keep `IPHONE_BIDIRECTIONAL_SYNC_ENABLED=false` in PHI production unless an owner-approved iPhone sync pilot window is actively running against the clean PHI production backend. Require Keychain auth, manual controls, sync target approval, foreground auto-sync off by default, pull-only background refresh off by default, conflict/retry behavior, backup/restore, and log review for that target. |
| Production iPhone sync backend gate is live | On 2026-06-02, the owner approved live production iPhone two-way sync against the clean PHI backend. Render env `IPHONE_BIDIRECTIONAL_SYNC_ENABLED=true` is now live on `clinic-case-manager-sync-backend-phi-production`; unauthenticated sync pull/push probes returned HTTP `401`, so the exposed routes still require verified auth. | Continue to require Microsoft Entra sign-in, saved connection settings, unpaused phone state, explicit sync target approval, operator/device settings, conflict review, backup/log ownership, and rollback readiness. Do not enable unrelated one-time import flags unless an import window is separately approved. |
| iPhone sync controls are now in normal builds | The owner needs a real sync path, but visible controls can confuse operators if backend sync is not enabled yet. First `Sync Now` for an approved backend/account can upload existing unsynced CDL cases; later local edits are dirty-tracked by stable ID and unchanged syncs send zero local case changes. Foreground web-refresh polling is pull-only; `Background Web Refresh` is pull-only; `Background Upload Pending Changes` can only retry already tracked due ledger changes. All still depend on approval/auth/backend gates. | Keep the phone paused by default, keep `Foreground Auto-Sync`, `Background Web Refresh`, and `Background Upload Pending Changes` off by default, require Entra sign-in/backend verification and explicit sync target approval, and do not approve the non-PHI rehearsal backend on a phone containing real clinic data for full `Sync Now`. |
| Physical iPhone synthetic sync smoke passed | On 2026-06-01, Settings -> Web Sync -> `Run Synthetic Sync Smoke` passed on a physical iPhone against the non-PHI prod-rehearsal backend during a time-boxed `IPHONE_BIDIRECTIONAL_SYNC_ENABLED=true` window. The phone reported `pushed=1`, `pulled=1`, `archived=1`, `conflicts=0`, `rejected=0`, and `cleanup=complete`. Follow-up verification confirmed `0` active cases, metadata-only `iphone_sync_*` audit activity, and no token/PHI/payload log-pattern hits. | Gate passed for non-PHI synthetic proof. The backend was returned to `IPHONE_BIDIRECTIONAL_SYNC_ENABLED=false`, `RUN_MIGRATIONS_ON_START=false`, and `OIDC_AUTH_DIAGNOSTICS_ENABLED=false`. Repeat against the separate clean PHI production backend only after owner signoff; do not use the rehearsal backend for real clinic phone data. |
| Physical-device sync status transitions partially proven | The smoke proved the successful generated-case path and cleanup counts on a real iPhone. Broader retry/conflict/status education still needs proof under controlled non-PHI conditions. | During any expanded iPhone sync pilot, record status-only evidence for pending upload, synced, waiting-to-retry, and needs-review/rejected states without screenshots containing PHI or tokens. |
| Expanded CDL scalar field parity is partial but growing | The current two-way CDL sync contract now includes `digitalCase`, `deliveryMode`, `shipDate`, `estimatedArrivalAtCdl`, and `nextWalkoverDate` across iPhone DTO/apply, backend API/database, backup import, and web detail/create/edit. These are safe operational scalar fields. | Continue expanding field parity in small reviewed batches. Keep labels, notes, raw OCR/charting text, attachments/images, handoff notes/proof attachments, report/PDF payloads, AI prompts/responses, Sheets state, audit records, and unrelated app entities out of sync until PHI/logging/audit requirements are approved. |
| Web/iPhone feature parity is incomplete | The owner wants the web app to eventually cover the same workflows as the iPhone app. The web stack now covers CDL dashboard/cases with live read-only refresh, import proof, a doctor-centric CDL queue view, copy/download daily doctor CDL status report drafts, and detail-page receive shortcuts, but it still does not cover every iPhone workflow. | Continue parity by workflow after sync safety: conflict/offline UX, import paperwork, in-house lab/operational assets, and other app areas. |

### P3 Cleanup

| Item | Impact | Recommendation |
| --- | --- | --- |
| Root README still calls the iOS app a demo app | Documentation tone mismatch for a production-critical clinic workflow. | Update wording in a later docs pass. |
| `allowIdempotentUpsert` is used for seed/idempotent support only | It is not used by normal write routes, but it bypasses conflict handling by design. | Keep `SEED_SYNTHETIC_DATA=false` in PHI environments and document seed-only use. |
| Token mode remains documented and implemented | Useful for staging/service bridge, but easy to misuse. | Keep docs blunt: no shared staff tokens for PHI access. |

## Explicit Audit Checks

| Check | Result |
| --- | --- |
| OIDC rejects missing/wrong issuer, audience, expiration, missing role, unknown role, and weak MFA claims | Passed by backend unit coverage in `sync-backend/tests/oidcAuth.test.ts`. Signature rejection is covered by `jose` verification through JWKS and negative-token tests. |
| Token mode remains staging/service bridge only | Passed by docs/config review. Token mode ignores browser role/user headers and uses server-side `SYNC_API_ROLE` and `SYNC_API_ACTOR_ID`. |
| Roles are backend-enforced | Passed. Routes use `requireRole` for viewer/operator/admin. |
| Web UI relies on `/v1/me` instead of browser role claims | Passed. OIDC sessions are verified through backend `/v1/me`; OIDC requests do not send `X-User-Role` or `X-User-Id`. |
| Audit logging avoids raw PHI values | Passed in code and tests. Audit stores changed field names, not field values. |
| Browser console logging exposes tokens or case payloads | No app `console.log`, `console.warn`, `console.info`, or `console.debug` usage found. Only server startup/migration/seed errors use `console.error`. Recorded hosted smoke found no browser console warnings/errors. |
| Backend logging exposes tokens, auth headers, database URLs, notes, OCR, attachments, or patient identifiers | No intentional raw payload logging found. Fastify redaction covers authorization headers, tokens, OAuth code fields, and database URL keys. Current audit scanned 100 recent backend Render log entries and found no `Bearer`, `Authorization`, access/id/refresh token, database URL, JWT-looking, or synthetic patient identifier patterns. |
| CORS stays pinned to expected origin and supports browser writes | Passed after the 2026-05-28 prod-rehearsal fix and custom-domain smoke. Render env and desired Blueprint config pin backend CORS to `https://www.cliniccasemanager.app`; preflight from that origin to `https://api.cliniccasemanager.app/v1/me` returned HTTP `204` with authenticated browser write methods allowed. The apex web origin is not the backend CORS origin. |
| Render env examples include required auth values | Mostly passed. Backend and web examples include token/OIDC values; production still needs owner-supplied IdP, CORS, DB, and secret-manager values. |
| Staging URLs are marked synthetic only | Passed in docs and service names. |
| Docs imply PHI production is already approved | No approving language found. Docs repeatedly state PHI production remains blocked. |
| Backups/restore documented before PHI pilot | Passed for non-PHI prod rehearsal. Docs require backup/restore gates, and the 2026-05-28 Render PITR restore into an isolated restore DB verified matching counts, sample `stable_id`, and audit rows. PHI production still needs owner signoff, vendor posture, and final production environment evidence before clinic data is entered. |
| Delete path is soft delete | Passed for backend API. DELETE routes call `softDeleteCase` and set `deletedAt`. |
| iPhone sync is disabled by default | Passed. The iPhone runtime sync client is present in normal builds, but sync remains paused by default, foreground auto-sync defaults off, sync requires backend `/v1/me` verification, explicit sync target approval, and `IPHONE_BIDIRECTIONAL_SYNC_ENABLED=true`, and must not be approved against non-PHI rehearsal from a phone containing real clinic data. |

## Owner Decisions Needed

- Which production IdP or access gateway will be used?
- Which vendor plans and BAAs cover hosting, Postgres, logs, backups, auth, and any monitoring/error reporting?
- Who receives `viewer`, `operator`, and `admin` roles?
- Should the first PHI pilot be read-only, operator edit-capable, or admin archive-capable?
- Which exact fields are approved for web display before iPhone sync exists?
- What MFA claim/value will be enforced, if the IdP exposes one?
- Who can approve onboarding/offboarding and emergency access?
- What audit retention, export, and review cadence is required?
- What are the production RPO/RTO targets for database restore?
- Who signs off on the final synthetic production smoke before PHI entry?

## Technical PRs Needed

- Verify production web security headers/CSP against the final deployed web, backend, and IdP origins, including OIDC callback/logout and browser devtools CSP checks.
- Run the production env preflight script against final Render/IdP settings and attach the no-secret `PASS` output to the PHI pilot release checklist.
- After PHI production preflight, hosted smoke, restore proof, log review, and owner evidence review are complete, run the PHI production resource gate with `npm run preflight:phi-production -- --env-file ..\.env.phi-production.local` and attach the no-secret `Status: PASS` output as the final GO record. This gate rejects non-PHI prod-rehearsal, synthetic staging, test, dev, localhost, and loopback resource identifiers before PHI entry. It also requires the Entra callback path to be exactly `/auth/callback` and requires `PHI_API_ORIGIN_POINTS_TO_PHI_BACKEND=true` after verifying the API origin routes to the clean PHI backend.
- Use the production smoke runner for `/health`, web root, `/v1/me`, role enforcement, case list, invalid-token rejection, OIDC header spoofing, optional synthetic conflict `409`, and audit lookup checks.
- Attach the completed non-PHI prod-rehearsal restore evidence to `docs/web-sync/phi-pilot-go-no-go.md`, then require owner signoff and final production environment evidence before clinic data is entered.
- Use `docs/web-sync/production-oidc-provider-setup.md` to configure the owner-selected IdP, then add any provider-specific runtime mapping tests if the provider cannot emit `ccm_role` directly.
- If the first PHI pilot needs existing iPhone lab data, follow `docs/web-sync/iphone-backup-import.md` for the disabled-by-default admin import flow. Import only a fresh `.ccmbackup` package folder or its `metadata.json`, never commit backup files, and keep iPhone sync disabled.
- For true two-way sync, extend the disabled iOS sync client shell with Keychain-backed auth, operator controls, pulled-change application, conflict/retry UX, and physical-device no-network-when-disabled proof before any phone connection is approved.

## Render And Env Work Needed

- Create separate PHI production services and database; do not reuse synthetic staging resources or database contents.
- Do not reuse the non-PHI prod-rehearsal database, restore database, or any database containing synthetic smoke cases, soft-deleted synthetic rows, or rehearsal audit rows.
- Cut over `https://www.cliniccasemanager.app` and `https://api.cliniccasemanager.app` to the clean PHI production services, or create distinct PHI production domains and update Entra, CORS, CSP, and web env accordingly.
- Populate an untracked `.env.phi-production.local` for the PHI production resource gate and keep it out of git. It must confirm separate PHI resource names, clean database state, BAA/vendor posture, backup/restore approval, log review approval, owner go/no-go, API origin cutover to the clean PHI backend, `IPHONE_SYNC_ENABLED=false`, and `IPHONE_BIDIRECTIONAL_SYNC_ENABLED=false`.
- Set backend env: `NODE_ENV=production`, `AUTH_MODE=oidc`, `DEV_AUTH_ENABLED=false`, `DATABASE_URL` from the approved database, exact `CORS_ORIGIN`, real OIDC issuer/audience/JWKS/role claim, `SEED_SYNTHETIC_DATA=false`, `SYNTHETIC_OIDC_IDP_ENABLED=false`, `LAB_WORKLOG_SYNC_ENABLED=false`, `LAB_WORKLOG_IMPORT_ENABLED=false`, and `LAB_WORKLOG_IMPORT_SESSION_ENABLED=false`.
- Set web env: `VITE_AUTH_MODE=oidc`, `VITE_DEV_AUTH_ENABLED=false`, production API base URL, production OIDC authority/client/redirect/scope/audience.
- Decide whether `RUN_MIGRATIONS_ON_START` is allowed after initial deploy; prefer manual gated migrations once PHI exists.
- Configure backup retention, restore ownership, monitoring, log retention, and alert routing.
- Review public ingress, IP allow lists, private networking, and any gateway/WAF requirement.
- Decide whether the first PHI pilot includes iPhone backup import. If yes, set `IPHONE_BACKUP_IMPORT_ENABLED=true` only for the approved import window and ensure `REQUEST_BODY_LIMIT_BYTES` is at least `IPHONE_BACKUP_IMPORT_MAX_BYTES`.
- Decide whether a separate lab row sync/import window is in scope. If yes, record `LAB_WORKLOG_OWNER_APPROVED_WINDOW=true` only for that exact backend/account/device scope and keep the approval separate from iPhone sync or CDL import approval.

## Auth And IdP Work Needed

- Configure a real OIDC client/application with production callback and logout URLs.
- Follow `docs/web-sync/production-oidc-provider-setup.md` for provider-neutral requirements and Auth0/Okta/Microsoft Entra/Cloudflare Access-style mappings.
- Issue a verified role claim such as `ccm_role` with only `viewer`, `operator`, or `admin`.
- Configure MFA and set `OIDC_MFA_CLAIM` plus exact `OIDC_REQUIRED_MFA_VALUE` only if the IdP provides a reliable claim.
- Confirm offboarded users lose access quickly.
- Confirm JWT key rotation and JWKS caching behavior with the chosen provider.
- Run negative checks for wrong issuer, wrong audience, missing role, unknown role, and forged browser headers against the production-like IdP.

## BAA/HIPAA And Vendor Posture Work Needed

- Render hosting and Render Postgres posture, including plan choice and BAA status.
- Auth provider BAA/HIPAA posture and MFA capability.
- Log storage/log drain vendor posture.
- Backup storage and restore tooling posture.
- Any future email/SMS/AI/monitoring processor posture.
- Written owner confirmation that synthetic staging success does not equal PHI production approval.

## Logging And Redaction Work Needed

- Keep request body logging disabled.
- Keep bearer tokens, auth headers, OAuth code fields, database URLs, and secret names redacted.
- Review Render runtime logs after production-like OIDC smoke with synthetic data.
- Confirm no browser console logging of tokens, patient identifiers, case payloads, OCR, notes, attachments, or reports.
- Confirm audit logs store field names and actor metadata only unless owner explicitly approves stronger protected audit payloads.

## Backup, Restore, And Rollback Work Needed

- Enable and document database backups before PHI data entry.
- Preserve the isolated prod-rehearsal restore evidence and define who may delete the restore target after owner review.
- Document rollback from failed deploy, bad migration, bad web edit, conflict storm, and backend outage.
- Keep web writes reversible through soft delete and audit review.
- Require a fresh iPhone `.ccmbackup` before any future iPhone sync pilot.

## iPhone Sync Blockers

iPhone sync remains a separate project. Before any iPhone-to-backend connection:

- Keep `IPHONE_BIDIRECTIONAL_SYNC_ENABLED=false` in production until the iOS sync client is ready for a controlled pilot.
- Keep the phone paused, keep sync target approval off, and keep `IPHONE_BIDIRECTIONAL_SYNC_ENABLED=false` until the owner approves a controlled iPhone sync pilot for the target environment.
- Do not approve a non-PHI rehearsal backend on an iPhone that contains real clinic data; first `Sync Now` for an approved backend/account can upload existing unsynced local CDL cases even though later unchanged syncs send zero local case changes.
- Do not change SwiftData schema or `ModelContainer` without migration, backup, restore, and rollback tests.
- Store Microsoft Entra access/refresh tokens in Keychain; do not paste or log raw tokens.
- Validate endpoints with the hardened outbound URL validator.
- Extend no-network-when-disabled proof from unit tests to physical-device smoke.
- Prove Microsoft Entra device-code sign-in, backend `/v1/me` verification, and token refresh on a physical iPhone pilot build, then keep manual/automatic sync behind owner-controlled pause and backend gates.
- Add an owner-approved conflict-resolution UX for local edits that collide with pulled backend changes or tombstones; current archive apply only removes previously tracked unchanged rows or accepts already-absent tracked rows.
- Add conflict handling that never silently overwrites local iPhone data.
- Preserve offline/local-first clinic operation if backend auth, network, or Render is unavailable.
- Keep web/iPhone feature parity as a multi-PR roadmap, not a hidden side effect of enabling sync.

## Suggested Next 5 PRs

1. `ops: provision and validate clean PHI production stack`
   - Create separate clean PHI backend, web/static, and database resources, configure production Entra/CORS/CSP, run production preflight/smoke/restore/log review, and do not enter PHI until the owner signs the final gate.

2. `feat: add iPhone sync tombstone and conflict UX`
   - Add migration-safe tombstone handling plus an operator conflict screen that never silently overwrites local phone data.

3. `ops: prove iPhone sync retry behavior on physical device`
   - With a non-PHI phone data set and owner-approved backend window, prove a local edit remains queued through a temporary network/backend/auth failure, shows retry state in Settings, and succeeds through foreground retry without duplicate pushes.

4. `ops: run expanded iPhone sync pilot regression`
   - After conflict/retry UX lands, rerun physical-device non-PHI sync smoke for viewer/operator/admin-equivalent behavior, retry, conflict, archive/tombstone, logs, and backup/restore rollback.

5. `feat: expand web parity by approved workflow`
   - Add the next owner-approved iPhone workflow to the web app only after its data contract, PHI/logging/audit requirements, and rollback path are reviewed.

Only after those pass should a broader PHI sync pilot be considered. iPhone sync should remain paused by default, target approval should remain off, and the backend should remain disabled until its own backup, restore, conflict, and offline-safety gates are proven.
