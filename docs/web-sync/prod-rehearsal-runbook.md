# Web Sync Production-Like Non-PHI Rehearsal Runbook

This runbook is the bridge between synthetic staging and any later PHI pilot. It creates or verifies a separate production-like Render stack with non-PHI synthetic data only.

It is not PHI production approval. Do not enter real clinic data, do not connect the iPhone app, and do not enable iPhone sync in this environment.

**Do not enter PHI into the non-PHI prod-rehearsal stack.** This rehearsal database contains synthetic smoke cases, soft-deleted synthetic rows, and rehearsal audit rows. The public custom domains were later moved to separate clean PHI production services; if they are ever repointed for a rehearsal, move them back to the clean PHI services or create distinct PHI production domains before PHI entry. The PHI gate requires `PHI_API_ORIGIN_POINTS_TO_PHI_BACKEND=true` only after the API origin is verified to route to the clean PHI backend.

The PHI pilot must also pass the separate resource gate:

```powershell
cd sync-backend
npm run preflight:phi-production -- --env-file ..\.env.phi-production.local
```

This gate must fail for the prod-rehearsal service names, database name, and any env values containing rehearsal, synthetic, staging, test, or dev. A passing non-PHI rehearsal does not satisfy this gate and must not be reused as PHI production approval.

## Current Status

- PR #46 merged into `main` at `92386b5f5dc0ed21b41b3a4c7b4a2f9287e7859a`.
- Existing synthetic staging has already proven viewer, operator, admin, conflict, audit, archive/soft-delete, token rotation, old-token rejection, and log-pattern review.
- Render workspace inspection after PR #46 showed only the existing synthetic staging backend/database. The production-rehearsal resources listed below were not present yet.
- This branch adds a separate Render Blueprint template: `deploy/render/web-sync-prod-rehearsal.yaml`.

## 2026-05-27 Non-PHI Rehearsal Execution Record

Main SHA used: `140651baa9f6984a5e093a638d1eb3c285d6c99f`.

Render workspace and project:

- Workspace: `My Workspace`
- Project: `Clinic Case Manager`
- Project/global env note: the `CCM` env group exists for the project, but prod-rehearsal database and OIDC values were set service-specifically. No synthetic-staging-only env values were copied into prod rehearsal without verification.

Separate non-PHI Render resources were provisioned:

- Backend service: `clinic-case-manager-sync-backend-prod-rehearsal` (`srv-d8bjeo6l51nc73db8i3g`)
- Backend origin: `https://clinic-case-manager-sync-backend-prod.onrender.com`
- Web service: `clinic-case-manager-web-prod-rehearsal` (`srv-d8bjeot7vvec739tppsg`)
- Web origin: `https://clinic-case-manager-web-prod-rehearsal.onrender.com`
- Database: `clinic-case-manager-sync-prod-rehearsal-db` (`dpg-d8bjdoi8qa3s73cmr8kg-a`)

Deploy and migration evidence:

- Backend deploy: `dep-d8bjeoel51nc73db8ing`, live from commit `140651baa9f6984a5e093a638d1eb3c285d6c99f`
- Initial web deploy: `dep-d8bjep57vvec739tpqlg`, live from commit `140651baa9f6984a5e093a638d1eb3c285d6c99f`
- Web origin rebuild after backend-origin correction: `dep-d8bjvcrbc2fs73eoc0tg`, live from commit `97db7ea16131994d5a242342407329dbf84e21dc`
- Backend safe OIDC diagnostics deploy: `dep-d8bl3j8g4nts73fqgpqg`, live from commit `3c38e88fd528470efc696b26857e42cb8068a926`
- Backend Entra audience correction deploy: `dep-d8bl59navr4c73er98k0`, live from commit `3c38e88fd528470efc696b26857e42cb8068a926`
- Backend diagnostics-off deploy: `dep-d8bl63bbc2fs738gb4d0`, live from commit `3c38e88fd528470efc696b26857e42cb8068a926`
- First deploy migration: one-off Render job `job-d8bjgipo3t8c73cfu8cg` ran `npm run migrate` and succeeded.
- `RUN_MIGRATIONS_ON_START=false` remained the steady-state service setting.

Microsoft Entra rehearsal configuration used:

- Issuer: `https://login.microsoftonline.com/457a7aa8-c607-4038-b524-feb766f50efe/v2.0`
- Audience: `bbbe8a8e-e6d9-48ad-ab51-4af8ea006b76`
- JWKS URL: `https://login.microsoftonline.com/457a7aa8-c607-4038-b524-feb766f50efe/discovery/v2.0/keys`
- User ID claim: `sub`
- Email claim: `preferred_username`
- Role claim: `roles`
- Web OIDC authority: `https://login.microsoftonline.com/457a7aa8-c607-4038-b524-feb766f50efe/v2.0`
- Web OIDC scope: `openid profile email api://bbbe8a8e-e6d9-48ad-ab51-4af8ea006b76/ClinicCaseManager.Access`
- MFA claim/value: not configured for this rehearsal because no reliable Entra MFA claim/value was supplied.

Checks completed:

- Follow-up validation from main `81b8925625d09facdd93b2c409baa6d70e06c829`: backend `/health` returned HTTP `200`, web root returned HTTP `200`, Render env confirmed `OIDC_AUDIENCE=bbbe8a8e-e6d9-48ad-ab51-4af8ea006b76`, and `OIDC_AUTH_DIAGNOSTICS_ENABLED=false`.
- Backend `/health`: HTTP `200`, `ok: true`.
- Web root: HTTP `200`.
- Web bundle backend-origin check after redeploy: passed. The deployed JS contains `https://clinic-case-manager-sync-backend-prod.onrender.com` and no stale backend origin.
- Production preflight: `PASS` using an untracked local env file.
- Invalid bearer token against `/v1/me`: HTTP `401`.
- Unauthenticated case list: HTTP `401`.
- Temporary safe OIDC diagnostics identified the first authenticated callback failure as `oidc_invalid_audience`; no token or raw claims were printed or committed.
- Backend `OIDC_AUDIENCE` was corrected to the Microsoft Entra client/application ID, `bbbe8a8e-e6d9-48ad-ab51-4af8ea006b76`.
- Browser OIDC callback retry passed after the audience correction: the web dashboard loaded, `/v1/me` verified `authMode=oidc`, and the signed-in rehearsal user was shown as `admin`.
- After the successful retry, `OIDC_AUTH_DIAGNOSTICS_ENABLED` was set back to `false`, the backend was redeployed, backend `/health` returned HTTP `200`, the dashboard still loaded, and invalid-token `/v1/me` returned only `{ "error": "authentication_required" }`.
- Browser admin create smoke: passed for one synthetic non-PHI case, `SYNTHETIC, S9201`; the detail view loaded with provider/lab/case metadata, `syncVersion=1`, and an audit summary with one `create` event.
- Local database restore drill dry-run: passed safety checks against local/docker-safe placeholder URLs and printed the redacted command plan for migrations, seed, backup, isolated restore database creation, restore, source/restored count verification, and sample `stable_id` comparison.
- Post-smoke backend log review: 100 recent backend log entries reviewed with zero pattern hits for `Bearer`, `Authorization`, access/id/refresh token names, JWT-looking values, database URLs, synthetic patient identifiers, patient identifier patterns, or raw case payload field names.
- Local temporary device-code, PKCE, smoke env, and restore-drill env files were deleted after the run; no untracked token/env/helper files remained.
- Backend log review: 100 recent Render log entries reviewed with no hits for `Bearer`, `Authorization`, access/id/refresh token names, JWT-looking values, database URLs, synthetic patient identifiers, patient identifier patterns, or raw case payload field names.
- Follow-up cleanup from main `219516564d4b18f745755f4a5494f1493a4fc7dd`: PR #53 added a gated backend-only synthetic admin repair helper, Web Sync CI passed, and the prod-rehearsal backend deploy `dep-d8c41ni8qa3s73flrtrg` went live from that merge commit. A dry-run one-off job `job-d8c42tl8nd3s7395bd4g` found exactly one active target with stable ID `74451b6f-9b49-4845-85fc-358b9e2b20ef`. Archive job `job-d8c437og4nts7386rqfg` then soft-deleted the target through the existing service/audit path, setting `deletedAt=2026-05-28T13:22:50.260Z`, moving `syncVersion` to `2`, and increasing audit events to `2`. Sanitized verification job `job-d8c43pcp3tds73avbv9g` confirmed no active matching synthetic case remained.
- Post-cleanup checks confirmed backend `/health` returned HTTP `200`, web root returned HTTP `200`, Render still had `AUTH_MODE=oidc`, `DEV_AUTH_ENABLED=false`, `SYNTHETIC_OIDC_IDP_ENABLED=false`, `OIDC_AUDIENCE=bbbe8a8e-e6d9-48ad-ab51-4af8ea006b76`, and `OIDC_AUTH_DIAGNOSTICS_ENABLED=false`.
- Post-cleanup backend service log review scanned 100 recent log entries with zero hits for `Bearer`, `Authorization`, access/id/refresh token names, JWT-looking values, credentialed database URLs, exact `SYNTHETIC, S9201`, or raw case payload field names. Cleanup job logs also had zero hits for tokens, raw JWTs, or credentialed database URLs. Render did echo the one-off command with the synthetic target expression split across string literals; no PHI, secrets, tokens, or database URLs appeared.
- Follow-up from main `76019f372b4aa9cfb9963643be21231cff02d8de`: backend `/health` returned HTTP `200`, web root returned HTTP `200`, and Render still had `AUTH_MODE=oidc`, `DEV_AUTH_ENABLED=false`, `SYNTHETIC_OIDC_IDP_ENABLED=false`, `OIDC_AUDIENCE=bbbe8a8e-e6d9-48ad-ab51-4af8ea006b76`, and `OIDC_AUTH_DIAGNOSTICS_ENABLED=false`. A raw Microsoft Entra device-code sign-in was approved after `Allow public client flows` was enabled, but the token exchange still failed with `invalid_client` / `AADSTS7000218`: Entra required `client_assertion` or `client_secret`. A second fresh device-code attempt produced the same result. No access token was returned, no smoke env file was committed, and transient local device-code files were deleted. A 100-line backend service log review after the attempts had zero hits for tokens, auth headers, JWT-looking values, database URLs, exact `SYNTHETIC, S9201`, or raw case payload field names.
- Follow-up from main `e91a55413771c23b99de8562a405f37bda18dfee`: after the Entra app registration was updated with Mobile/Desktop public-client redirect URIs, raw Microsoft Entra device-code acquisition succeeded without a client secret. Safe decoded access-token claims matched the backend expectations: issuer `https://login.microsoftonline.com/457a7aa8-c607-4038-b524-feb766f50efe/v2.0`, audience `bbbe8a8e-e6d9-48ad-ab51-4af8ea006b76`, role `admin`, and scope `ClinicCaseManager.Access`. Read-only CLI smoke passed for backend health, web root, `/v1/me`, admin role, case list, invalid-token `401`, and forged `X-User-Role` / `X-User-Id` headers ignored. Synthetic admin write smoke then passed for create, update, stale-write `409 sync_conflict`, audit lookup, and admin archive/soft-delete cleanup after the explicit `SMOKE_NON_PHI_CONFIRMED=true` override was added. A final read-only smoke showed `0` active cases. The local smoke env/device-code files were deleted. A 100-line backend service log review after smoke had zero hits for tokens, auth headers, JWT-looking values, database URLs, `SYNTHETIC, S9201`, synthetic smoke patient identifiers, patient identifier patterns, or raw case payload field names.
- Final blocker follow-up from main `e7de12485482af6982ddb6d5e6464d98e19c2ef1`: backend `/health` and web root returned HTTP `200`, Render still had `OIDC_AUDIENCE=bbbe8a8e-e6d9-48ad-ab51-4af8ea006b76`, and `OIDC_AUTH_DIAGNOSTICS_ENABLED=false`. Read-only CLI smoke with a fresh local Entra access token passed and confirmed `0` active cases before browser testing. Browser edit/archive failure was reproduced as a CORS preflight issue: `PUT` was not allowed by `Access-Control-Allow-Methods`, so the request never reached the backend route. Commit `867bfc2b5420c73ecfcc01dcd169d8cb32a18209` added explicit CORS support for `GET`, `POST`, `PUT`, `DELETE`, and `OPTIONS`, plus a regression test for authenticated browser write preflights. Prod-rehearsal backend deploy `dep-d8c52c7avr4c73efpn4g` went live from that commit.
- Hosted browser UI proof after deploy `dep-d8c52c7avr4c73efpn4g`: using the non-PHI prod-rehearsal web and backend origins, the admin browser flow created a synthetic case with HTTP `201`, edited it with HTTP `200`, archived/soft-deleted it with HTTP `200`, verified `0` active cases afterward, and verified `3` audit events. Browser console issue count was `0`. Temporary synthetic UI test records created during diagnosis were soft-deleted through authenticated backend/admin paths; no hard delete was used.
- Post-fix backend log review: 100 recent backend service log entries were reviewed after the browser proof with zero hits for `Bearer`, `Authorization`, access/id/refresh token names, JWT-looking values, database URLs, patient identifier patterns, or raw case payload field names.
- Role proof follow-up from main `35847f3bd6eb90d84f2f36fcea45f7f4d8f1ca9e`: backend `/health` and web root returned HTTP `200`, Render still had `OIDC_AUDIENCE=bbbe8a8e-e6d9-48ad-ab51-4af8ea006b76`, and `OIDC_AUTH_DIAGNOSTICS_ENABLED=false`. Microsoft Entra app-role assignments were temporarily changed for the rehearsal test account only, with fresh local device-code access tokens acquired after each role change and no token values printed or committed.
- Viewer proof passed: `/v1/me` returned `authMode=oidc` and role `viewer`; read-only CLI smoke passed for backend health, web root, case list, invalid-token `401`, and forged `X-User-Role` / `X-User-Id` ignored. Direct synthetic `POST`, `PUT`, and `DELETE` attempts with the viewer token returned HTTP `403`, proving viewer cannot write or archive.
- Operator proof passed: `/v1/me` returned `authMode=oidc` and role `operator`; synthetic write smoke passed for create, update, stale-write `409 sync_conflict`, and audit lookup. A direct archive attempt with the operator token returned HTTP `403`, proving operator cannot archive.
- Final admin restore/cleanup passed: the rehearsal account was returned to `admin`, `/v1/me` verified role `admin`, one operator-created synthetic case was soft-deleted through the admin backend path, cleanup audit metadata was present, and the active case list returned to `0`. No hard delete was used.
- Post-role-proof backend log review: 100 recent backend service log entries were reviewed with zero hits for `Bearer`, `Authorization`, access/id/refresh token names, JWT-looking values, database URLs, patient identifier patterns, or raw case payload field names. Local smoke env, Graph token, and device-code files were deleted after the run.
- Restore evidence follow-up from main `9dfb2c01fde72fb4037c157f353b5d60f2732410`: PR #58 was merged first. Render PITR reported `recoveryStatus=AVAILABLE` for source database `clinic-case-manager-sync-prod-rehearsal-db` (`dpg-d8bjdoi8qa3s73cmr8kg-a`) beginning at `2026-05-27T18:26:40Z`.
- Isolated restore target provisioned: `clinic-case-manager-sync-prod-rehearsal-restore-db` (`dpg-d8c5t2vavr4c73egndo0-a`), restored to Render database name `ccm_sync_prod_rehearsal_0x7i`, requested for restore time `2026-05-28T15:10:00Z`, and became `available` after approximately 2.5 minutes. The restore target is separate from both the source prod-rehearsal database and the synthetic staging database.
- Restore verification passed through Render one-off jobs with safe output only. Source verification job `job-d8c5se0g4nts7388k8cg` recorded `total=7`, `active=0`, `soft_deleted=7`, sample `stable_id=1a6c97f8-aef0-48dd-b94a-0d5050a29031`, and `audit=18`. Compare job `job-d8c5va57vvec73dfdla0` confirmed the restored database matched: `total=7`, `active=0`, `soft_deleted=7`, the same sample `stable_id`, and `audit=18`, then printed `RESTORE_DRILL_VERIFY PASS isolated_restore_counts_sample_and_audit_match`.
- Restore safety cleanup passed: a temporary `RESTORE_DRILL_RENDER_API_KEY` service env var was added only so the one-off compare job could fetch restore connection info inside Render, then deleted and verified absent. `OIDC_AUTH_DIAGNOSTICS_ENABLED=false`, `AUTH_MODE=oidc`, `SYNTHETIC_OIDC_IDP_ENABLED=false`, and backend `/health` returned HTTP `200` afterward. No new backend deploy was triggered by the temporary env work.
- Post-restore log review passed: 100 recent backend service log entries plus restore source/compare job logs had zero hits for `Bearer`, `Authorization`, access/id/refresh token names, JWT-looking values, database URLs, patient identifier patterns, or raw case payload field names.
- Custom-domain follow-up from main `31a439abb793c3db0ccd0d3bab732ffad2b485be`: the working browser origin was confirmed from Chrome as `window.location.origin=https://www.cliniccasemanager.app`. The dashboard loaded through Microsoft Entra OIDC as `verified Entra admin-role user` with role `admin`, backend status online, and `0` open cases. Backend custom-domain health `https://api.cliniccasemanager.app/health` returned HTTP `200` with `ok: true`. Render env confirmed backend `CORS_ORIGIN=https://www.cliniccasemanager.app`, web `VITE_API_BASE_URL=https://api.cliniccasemanager.app`, and web `VITE_OIDC_REDIRECT_URI=https://www.cliniccasemanager.app/auth/callback`. The Entra callback URL used for the working login was `https://www.cliniccasemanager.app/auth/callback`. The deployed web CSP `connect-src` includes `'self'`, `https://api.cliniccasemanager.app`, `https://clinic-case-manager-sync-backend-prod.onrender.com`, and `https://login.microsoftonline.com`; the custom API backend origin in that header is `https://api.cliniccasemanager.app`. Browser CORS preflight from `https://www.cliniccasemanager.app` to `https://api.cliniccasemanager.app/v1/me` returned HTTP `204` with `Access-Control-Allow-Origin=https://www.cliniccasemanager.app` and methods `GET, POST, PUT, DELETE, OPTIONS`. The apex `https://cliniccasemanager.app` serves the web app, but backend CORS is intentionally pinned to the working `www` origin for this rehearsal.
- Custom-domain cutover hardening from main `00858cac7bead0eb610eff59631e8af6faec1434`: `https://www.cliniccasemanager.app` is the canonical web origin for OIDC and backend CORS. The prod-rehearsal Render Blueprint now uses `CORS_ORIGIN=https://www.cliniccasemanager.app`, `VITE_API_BASE_URL=https://api.cliniccasemanager.app`, `VITE_OIDC_REDIRECT_URI=https://www.cliniccasemanager.app/auth/callback`, and a web CSP `connect-src` containing only `'self'`, `https://api.cliniccasemanager.app`, and `https://login.microsoftonline.com`. The previous Render backend service-origin fallback is removed from the desired cutover config.
- Final custom-domain cutover from main `7faec3493dd3cc69e58fa20864dd3bd7982f306c`: PR #61 was merged, `clinic-case-manager-web-prod-rehearsal` was redeployed from the merge commit, and live custom-domain smoke passed. Live CSP `connect-src` is now `'self' https://api.cliniccasemanager.app https://login.microsoftonline.com` and no longer includes the old Render backend service-origin fallback. `https://www.cliniccasemanager.app` loaded, `https://api.cliniccasemanager.app/health` returned `ok: true`, Microsoft Entra login loaded the dashboard with backend-confirmed `admin` role, active cases remained `0`, and browser console review found no CSP or CORS warnings/errors.
- iPhone backup import follow-up from main `8cc58b83699cde7128909dfffa14b577159fb014`: PR #65 was merged, prod-rehearsal backend deploy `dep-d8cbh6v7f7vs73d2qkpg`, web deploy `dep-d8cbh76l51nc739o2b70`, and migration job `job-d8cbhqek1jcs738ppbv0` completed successfully. Because Chrome file upload automation was blocked by extension file-access restrictions, the hosted import proof used a temporary token-mode admin API smoke with an in-memory synthetic `metadata.json` fixture. Dry-run found two new synthetic cases and committed nothing; commit imported two cases and produced metadata-only import audit events; repeated dry-run/commit reported both cases unchanged with no duplicates; admin cleanup soft-deleted both imported cases through the normal archive path; active cases returned to `0`. The backend was restored to `AUTH_MODE=oidc` with `IPHONE_BACKUP_IMPORT_ENABLED=false`, `OIDC_AUTH_DIAGNOSTICS_ENABLED=false`, `SYNTHETIC_OIDC_IDP_ENABLED=false`, `SEED_SYNTHETIC_DATA=false`, `RUN_MIGRATIONS_ON_START=false`, and no `SYNC_API_TOKEN`; restore deploy `dep-d8cbqbkua31s73at1of0` went live and invalid-token `/v1/me` returned HTTP `401`. A 100-line backend log review found no token, auth-header, JWT-looking, database URL, synthetic import identifier, patient identifier field, or raw payload field-name hits.
- Repeatable iPhone import runner follow-up from main `bf92b653b17215e3f918e188aa36dffb97a58da6`: `npm run smoke:iphone-import` now provides an owner-runnable hosted import proof with an untracked env file and synthetic `.ccmbackup` fixture. The non-PHI prod-rehearsal backend was temporarily switched to token-mode admin import for deploy `dep-d8cdc16gvqtc7383vgo0`. The first cleanup attempt exposed a runner bug where an empty `DELETE` carried `Content-Type: application/json`; the runner now omits JSON content type unless a JSON body exists. After soft-deleting the temporary synthetic imports through the normal API path, a fresh synthetic fixture passed the full runner: health, dry-run, commit, case-list verification, idempotent re-import, metadata-only audit lookup, cleanup archive, and final active case count `0`. Restore deploy `dep-d8cdeh68bjmc73c24rr0` returned the backend to `AUTH_MODE=oidc`, `IPHONE_BACKUP_IMPORT_ENABLED=false`, `OIDC_AUTH_DIAGNOSTICS_ENABLED=false`, `SYNTHETIC_OIDC_IDP_ENABLED=false`, `SEED_SYNTHETIC_DATA=false`, `RUN_MIGRATIONS_ON_START=false`, and no `SYNC_API_TOKEN`; backend health stayed green. A 100-entry backend log review found zero hits for token/auth header terms, access/id/refresh token names, JWT-looking values, database URLs, synthetic import identifiers, patient identifier field names, or raw case payload field names. Local token/env/fixture files were deleted.

Checks blocked or not run:

- Browser file-picker import smoke remains blocked by Codex Chrome Extension file-upload permissions, but the hosted backend import API path has non-PHI synthetic proof. No current non-PHI prod-rehearsal restore blocker remains. PHI production still requires separate clean PHI production resources, custom-domain cutover or distinct PHI domains, owner go/no-go, BAA/HIPAA vendor posture, final production env preflight, production-origin CSP/header smoke, and fresh iPhone `.ccmbackup` before any future iPhone sync pilot.

Safety confirmations:

- No PHI production deployment happened.
- No real clinic data was entered.
- No iPhone sync was enabled.
- No iPhone runtime files, SwiftData schema, or `ModelContainer` settings were changed.
- No secrets, tokens, credentialed URLs, screenshots, backups, OCR dumps, or production credentials were committed.

## Required Render Resources

Use separate Render resources. Do not reuse the synthetic staging database.

- Backend: `clinic-case-manager-sync-backend-prod-rehearsal`
- Web: `clinic-case-manager-web-prod-rehearsal`
- Database: `clinic-case-manager-sync-prod-rehearsal-db`
- Backend custom API origin: `https://api.cliniccasemanager.app`
- Backend Render service origin: `https://clinic-case-manager-sync-backend-prod.onrender.com`
- Web custom OIDC/CORS origin: `https://www.cliniccasemanager.app`
- Web Render service origin: `https://clinic-case-manager-web-prod-rehearsal.onrender.com`

## Before Provisioning

The owner must supply these non-secret decisions before the stack can be made useful:

- Chosen staging/production-like OIDC provider.
- OIDC issuer HTTPS URL.
- API audience expected in access tokens.
- JWKS HTTPS URL.
- SPA client ID.
- Role claim that emits `viewer`, `operator`, or `admin`, preferably `ccm_role`.
- MFA claim and exact required value, if the provider exposes a reliable MFA assurance claim.
- Confirmation that this rehearsal is non-PHI and may use synthetic cases only.
- Approval for any paid Render database/service plans needed for the rehearsal.

The actual client IDs, tokens, database URLs, and provider secrets must live only in Render or local untracked env files.

## Required Backend Env

Configure the backend service with:

```text
NODE_ENV=production
AUTH_MODE=oidc
DEV_AUTH_ENABLED=false
SYNTHETIC_OIDC_IDP_ENABLED=false
DATABASE_URL=<Render prod-rehearsal DB URL, stored only in Render>
CORS_ORIGIN=https://www.cliniccasemanager.app
OIDC_ISSUER=<chosen IdP issuer HTTPS URL>
OIDC_AUDIENCE=<chosen API audience>
OIDC_JWKS_URL=<chosen IdP JWKS HTTPS URL>
OIDC_USER_ID_CLAIM=sub
OIDC_EMAIL_CLAIM=email
OIDC_ROLE_CLAIM=ccm_role
OIDC_MFA_CLAIM=<only if reliable>
OIDC_REQUIRED_MFA_VALUE=<required if OIDC_MFA_CLAIM is set>
OIDC_AUTH_DIAGNOSTICS_ENABLED=false
SEED_SYNTHETIC_DATA=false
RUN_MIGRATIONS_ON_START=false
LOG_LEVEL=info
```

Use `RUN_MIGRATIONS_ON_START=true` only during an approved first-deploy migration window, then return it to `false`.

## Required Web Env

Configure the web service with:

```text
VITE_AUTH_MODE=oidc
VITE_DEV_AUTH_ENABLED=false
VITE_API_BASE_URL=https://api.cliniccasemanager.app
VITE_OIDC_AUTHORITY=<chosen IdP authority HTTPS URL>
VITE_OIDC_CLIENT_ID=<chosen SPA client ID>
VITE_OIDC_REDIRECT_URI=https://www.cliniccasemanager.app/auth/callback
VITE_OIDC_SCOPE=openid profile email
VITE_OIDC_AUDIENCE=<only if the provider requires an audience request parameter>
```

For Microsoft Entra, include the exposed API scope in `VITE_OIDC_SCOPE`, for example `openid profile email api://<application-id-uri>/<scope-name>`, and leave `VITE_OIDC_AUDIENCE` blank unless the chosen provider setup requires it.

## CSP Header Gate

Render static headers are literal. Before deploying `deploy/render/web-sync-prod-rehearsal.yaml`, confirm the web CSP is aligned to the actual prod-rehearsal backend and IdP origins.

The deployed `connect-src` must include only:

- `'self'`
- `https://api.cliniccasemanager.app`
- the approved IdP/OIDC authority origin

Do not use wildcard origins, `unsafe-inline`, or `unsafe-eval`.

The custom-domain cutover config intentionally excludes the backend Render service origin fallback from `connect-src`. If a fallback origin is temporarily reintroduced for troubleshooting, record the reason, keep it non-PHI only, remove it immediately after diagnosis, and do not treat the environment as PHI-ready while the fallback is present.

## Provisioning Sequence

1. Create the Render Blueprint from `deploy/render/web-sync-prod-rehearsal.yaml`.
2. Confirm the database name is `clinic-case-manager-sync-prod-rehearsal-db`.
3. Confirm backend and web service names include `prod-rehearsal`.
4. Set all OIDC values in Render. Do not commit them.
5. Confirm `SYNTHETIC_OIDC_IDP_ENABLED=false`.
6. Confirm `SEED_SYNTHETIC_DATA=false`.
7. Confirm `RUN_MIGRATIONS_ON_START=false`.
8. For the first migration only, open an approved migration window:
   - take a database backup or snapshot first if the DB is not empty
   - temporarily set `RUN_MIGRATIONS_ON_START=true`
   - deploy the backend once
   - verify migrations succeeded
   - set `RUN_MIGRATIONS_ON_START=false`
9. Deploy the web service after the CSP placeholder and OIDC env values are final.

### Readiness rollout and migration order

Keep `RUN_MIGRATIONS_ON_START=false` for the readiness rollout. Use the non-PHI practice copy for the first rehearsal.

1. Deploy a backend that serves `GET /ready` while Render still checks `/health`. Confirm both endpoints return 200.
2. After Tina approves D11, set the rehearsal backend's single line in `deploy/render/web-sync-prod-rehearsal.yaml` to `healthCheckPath: /ready`. Verify Render reports a healthy rehearsal backend. The production change needs separate approval after rehearsal evidence is recorded.
3. For the next release, pass the rollback scanner's expand-only migration check and back up the database. Run `npm run migrate` from the incoming release before deploying its backend. Verify the ledger with `npm run migrate:verify` from that same release.
4. Before deploying the incoming backend, verify the running backend still returns 200 with `detail: "schema_ahead"` if the migration added ledger rows. Deploy the incoming backend and verify `/ready` returns 200 with `ok: true`.
5. If the deploy fails, keep or redeploy the previously verified, rollback-compatible release with `/ready` support. Leave the expanded schema in place. The rollback target should also return 200 with `detail: "schema_ahead"` when the database contains newer migrations. Record the migrate, deploy, and rollback results before requesting the production health-check change.

Readiness returns HTTP 503 with a bounded failure code. Use these codes to decide whether to proceed with a deploy.

| Code | Meaning |
| --- | --- |
| `database_unavailable` | The DB connection or probe failed or timed out. |
| `schema_behind` | One or more migrations required by the release are missing from the end of the ledger. Run `npm run migrate` from this release. |
| `schema_mismatch` | The ledger is invalid (including a gap inside it, which `npm run migrate` cannot fill) or a recorded migration's filename or checksum differs from the release. |
| `release_manifest_invalid` | The running artifact's migration manifest failed to load or validate. Check the artifact. This code logs once at backend startup. |

`migrate:verify` is strict. Run it from the release whose complete ledger you expect to see. On an older release, extra applied migrations yield `missing_from_release` even when `/ready` returns 200 for that release. `/health` reports process liveness throughout the rollout.

## Production Env Preflight

Create an untracked local file such as `.env.prod-rehearsal-preflight.local`. Do not commit it.

Example shape:

```text
NODE_ENV=production
AUTH_MODE=oidc
DEV_AUTH_ENABLED=false
SYNTHETIC_OIDC_IDP_ENABLED=false
SEED_SYNTHETIC_DATA=false
DATABASE_URL=<Render prod-rehearsal database URL>
CORS_ORIGIN=https://www.cliniccasemanager.app
OIDC_ISSUER=<chosen IdP issuer HTTPS URL>
OIDC_AUDIENCE=<chosen API audience>
OIDC_JWKS_URL=<chosen IdP JWKS HTTPS URL>
OIDC_ROLE_CLAIM=ccm_role
RUN_MIGRATIONS_ON_START=false
VITE_AUTH_MODE=oidc
VITE_DEV_AUTH_ENABLED=false
VITE_API_BASE_URL=https://api.cliniccasemanager.app
VITE_OIDC_AUTHORITY=<chosen IdP authority HTTPS URL>
VITE_OIDC_CLIENT_ID=<chosen SPA client ID>
VITE_OIDC_REDIRECT_URI=https://www.cliniccasemanager.app/auth/callback
CSP_CONNECT_SRC=https://api.cliniccasemanager.app <chosen IdP authority origin>
```

Run:

```powershell
cd sync-backend
npm run preflight:production -- --env-file ..\.env.prod-rehearsal-preflight.local
```

Expected result: `PASS`. Any `FAIL` blocks the rehearsal until fixed.

If prod-rehearsal OIDC callback troubleshooting needs backend rejection detail, temporarily set `OIDC_AUTH_DIAGNOSTICS_ENABLED=true` only on the non-PHI rehearsal backend, redeploy, retry one synthetic sign-in, record only the safe rejection reason, then immediately set it back to `false` and redeploy. Do not enable diagnostic auth reasons for PHI production; the production preflight must fail if this flag is true.

## Backup/Restore Drill

The local drill script intentionally refuses production-looking remote databases. For the production-like Render rehearsal, use managed Render backup/restore or an explicit `pg_dump`/`pg_restore` process against the non-PHI rehearsal database only.

Required evidence:

- backup or snapshot identifier
- source case count
- restored case count
- known synthetic stable ID present after restore
- audit row count check
- restored database is isolated from synthetic staging and any future PHI production
- migration rollback step rehearsed or explicitly marked not applicable for the current schema
- RPO target
- RTO target
- operator name
- owner signoff

If running the local dry-run command to verify the checklist:

```powershell
cd sync-backend
$env:ALLOW_SYNTHETIC_DB_DRILL="true"
$env:NODE_ENV="development"
$env:DATABASE_URL="postgres://localhost:5433/ccm_sync_dev"
npm run drill:db-restore -- --dry-run
```

Do not run destructive database drill commands against Render unless the target database is the non-PHI prod-rehearsal database and the owner has approved the drill.

## Smoke Runner

Run read-only smoke first with an untracked env file:

```text
SMOKE_WEB_URL=https://www.cliniccasemanager.app
SMOKE_BACKEND_URL=https://api.cliniccasemanager.app
SMOKE_OIDC_ACCESS_TOKEN=<temporary access token from approved IdP>
SMOKE_EXPECTED_AUTH_MODE=oidc
SMOKE_EXPECTED_ROLE=viewer
SMOKE_SKIP_WRITE_TESTS=true
SMOKE_EXPECT_SYNTHETIC_ONLY=true
SMOKE_ENVIRONMENT_LABEL=prod-rehearsal-non-phi
```

Run:

```powershell
cd sync-backend
npm run smoke:production -- --env-file ..\.env.prod-rehearsal-smoke.local
```

After read-only smoke passes, run synthetic write smoke only with owner-approved temporary operator/admin access:

```text
SMOKE_SKIP_WRITE_TESTS=false
SMOKE_ALLOW_SYNTHETIC_WRITE_TESTS=true
SMOKE_EXPECT_SYNTHETIC_ONLY=true
SMOKE_NON_PHI_CONFIRMED=true
SMOKE_EXPECTED_ROLE=operator
```

Use `SMOKE_EXPECTED_ROLE=admin` only when intentionally testing archive/soft-delete cleanup. Remove elevated access immediately after the smoke run.

## iPhone Import Smoke Runner

If the rehearsal needs to prove `.ccmbackup` import without relying on browser file-picker automation, use the dedicated synthetic import smoke runner during an approved non-PHI import window:

```text
IMPORT_SMOKE_BACKEND_URL=https://api.cliniccasemanager.app
IMPORT_SMOKE_API_TOKEN=<temporary admin token only>
IMPORT_SMOKE_EXPECT_SYNTHETIC_ONLY=true
IMPORT_SMOKE_EXPECTED_RECORDS=2
IMPORT_SMOKE_EXPECTED_FINAL_ACTIVE_COUNT=0
```

For one-time import session proof, create the session from the admin import page or API and add:

```text
IMPORT_SMOKE_SESSION_ID=<session UUID>
IMPORT_SMOKE_SESSION_CODE=<one-time code shown once>
```

Run it with a local synthetic package folder:

```powershell
cd sync-backend
npm run smoke:iphone-import -- --env-file ..\.env.iphone-import-smoke.local --fixture-dir ..\SyntheticSmoke.ccmbackup
```

The runner uploads the package folder as multipart form data, checks dry-run, commit, reuse rejection or idempotency, audit metadata, admin archive cleanup, and final active case count, and prints no secrets or raw backup payloads. Restore the backend to `AUTH_MODE=oidc`, `IPHONE_BACKUP_IMPORT_ENABLED=false`, `IPHONE_IMPORT_SESSION_ENABLED=false`, and `OIDC_AUTH_DIAGNOSTICS_ENABLED=false` immediately after the smoke window.

2026-05-28 hosted session-mode evidence from main `8c376074ffe5c5e3c7d5494ae39674ea5598172b` passed with a local synthetic two-record `.ccmbackup` package and a one-time session code. The smoke used backend deploy `dep-d8ced9e8bjmc73c2pil0` for the temporary non-PHI import window and final restore deploy `dep-d8ceg7m8bjmc73c2rong` to return the backend to OIDC/import-disabled state. Results: health passed, dry-run found two new synthetic records, commit imported two synthetic records, session-code reuse returned HTTP `409`, audit metadata covered both records, admin cleanup soft-deleted both records, final active case count returned to `0`, and a 100-entry backend log review found no token/auth/JWT/database URL/session-code/patient identifier/raw payload pattern hits. Local token/env/fixture files were deleted after the run. This is non-PHI session-upload proof only; keep the import/session flags disabled outside an approved test or import window.

When the iPhone app is available, the manual Settings -> Data backup -> Upload backup to web flow can use the web panel's `Copy iPhone Setup` action and the phone screen's `Paste Session Details` action to fill the approved backend API URL, session ID, and one-time code. Treat the copied setup text, session ID, and code as local-only smoke inputs and do not paste them into docs, screenshots, tickets, or ChatGPT. The phone creates a temporary metadata-only CDL case export, uploads only `metadata.json`, previews counts first, commits only after the operator accepts the preview, clears the one-time code after commit, and does not enable background sync. Use `docs/web-sync/iphone-device-upload-smoke.md` for the owner-run physical iPhone smoke procedure.

2026-05-29 physical iPhone upload smoke status: pending owner/device availability. Current hosted checks passed from main `aa86233aa4f6593d023907a4f3062a78d337762f`: web root HTTP `200`, API health `ok: true`, invalid-token `/v1/me` returned generic HTTP `401`, and a session-upload probe returned HTTP `404 not_found`, consistent with `IPHONE_BACKUP_IMPORT_ENABLED=false` and `IPHONE_IMPORT_SESSION_ENABLED=false`. Do not open the import/session-enabled Render window until the owner is ready to immediately run the non-PHI physical iPhone preview/commit flow.

## Log Review

Review Render backend and web logs after the preflight, migration window, smoke runner, and browser walkthrough.

The review must find no:

- bearer tokens
- OIDC access, ID, or refresh tokens
- raw JWTs
- database URLs or credentials
- patient identifiers
- raw case payloads
- notes, OCR, attachments, photos, or reports
- production PHI

Browser console review must also show no tokens, case payloads, PHI, or CSP violations during login, callback, dashboard load, detail open, edit, archive, and logout.

## Go/No-Go Checklist

This rehearsal is a go only if all items are true:

- Separate prod-rehearsal database was used.
- `AUTH_MODE=oidc`.
- `DEV_AUTH_ENABLED=false`.
- `SYNTHETIC_OIDC_IDP_ENABLED=false`.
- `SEED_SYNTHETIC_DATA=false`.
- `RUN_MIGRATIONS_ON_START=false` after the first approved migration.
- Production preflight passed.
- Read-only OIDC smoke passed.
- Synthetic write/conflict/audit smoke passed if owner approved write testing.
- Admin archive cleanup smoke passed if owner approved admin testing.
- Backup/restore drill evidence is recorded.
- Log review passed.
- No PHI, real clinic data, screenshots, backups, OCR dumps, tokens, or secrets were committed.
- No iPhone sync was enabled.

## Physical iPhone Sync Smoke Gate

The normal iPhone build now contains the Web Sync client, but `Sync Now` and foreground auto-sync require explicit approval for the current iPhone/backend target before they can scan local CDL rows and push ledger-prepared changes. `Background Web Refresh` is separate, defaults Off, also requires the saved sign-in/resume/target-approval gates, and remains pull-only when iOS allows it. `Background Upload Pending Changes` is also separate, defaults Off, requires the same safety gates, and can only retry already tracked due ledger changes after one approved manual or foreground sync baseline; it cannot perform first sync, scan the complete local case list, or infer archives from missing local rows. First sync for an approved backend/account can still prepare existing unsynced local rows, while later unchanged syncs send zero local case changes. `Preview Sync` can run without that approval because it counts prepared local changes without pushing local payloads.

Use Settings -> Web Sync -> `Run Synthetic Sync Smoke` as the first physical iPhone proof against this non-PHI environment. That action sends one generated synthetic case (`SYNTHETIC, S9701` / `SYNC-SMOKE-S9701`) through the same sync push/pull/archive API path, then cleans it up. It does not read or upload the phone's real local CDL case list. If cleanup fails, cleanup the named synthetic case through the web app or the existing gated synthetic cleanup helper; do not hard-delete records.

Do not approve this non-PHI prod-rehearsal backend on any iPhone that contains real clinic data. A physical iPhone two-way smoke against prod rehearsal must use a synthetic-only phone data set, or the team must first cut over to separate clean PHI production resources and complete owner signoff. Keep `IPHONE_BIDIRECTIONAL_SYNC_ENABLED=false` unless an approved, time-boxed non-PHI physical smoke window is actively running.

2026-06-01 physical iPhone synthetic sync smoke status: passed. The backend gate was opened only for the non-PHI smoke window with `IPHONE_BIDIRECTIONAL_SYNC_ENABLED=true`; the owner used a physical iPhone with the latest build to sign in through Microsoft Entra and run Settings -> Web Sync -> `Run Synthetic Sync Smoke`; the result was `pushed=1`, `pulled=1`, `archived=1`, `conflicts=0`, `rejected=0`, and `cleanup=complete`. Follow-up verification confirmed `0` active cases, metadata-only `iphone_sync_*` audit activity, no token/PHI/payload log-pattern hits, and the backend gate was returned to `IPHONE_BIDIRECTIONAL_SYNC_ENABLED=false` with `RUN_MIGRATIONS_ON_START=false` and `OIDC_AUTH_DIAGNOSTICS_ENABLED=false`. No PHI was used, no iPhone complete-snapshot `Sync Now` was run, and no synthetic smoke case was intentionally left active.

Remaining PHI production blockers after this rehearsal:

- BAA/HIPAA posture confirmation for hosting, database, logs, backups, auth, and any monitoring.
- Owner-approved staff roster and onboarding/offboarding process.
- Owner-approved first PHI pilot scope.
- Fresh iPhone `.ccmbackup` before any future iPhone connection.
