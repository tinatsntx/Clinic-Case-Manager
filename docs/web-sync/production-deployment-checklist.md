# Production Deployment Checklist

Production PHI must not flow through the web/backend stack until every item below is satisfied.

For synthetic-only Render staging, use `docs/web-sync/synthetic-staging-deployment-checklist.md` instead. Passing staging smoke tests does not unblock production PHI use.

Production authentication and role mapping must follow `docs/web-sync/production-auth-plan.md` and the provider-specific setup guide in `docs/web-sync/production-oidc-provider-setup.md` before any PHI use.

Final PHI pilot owner signoff must follow `docs/web-sync/phi-pilot-go-no-go.md`. The technical non-PHI rehearsal is not sufficient by itself; owner go/no-go, BAA/HIPAA posture, backup/log ownership, MFA policy, role roster, and pilot scope are still required before clinic data is entered.

**P0: Do not enter PHI into the non-PHI prod-rehearsal stack.** The non-PHI prod-rehearsal stack has synthetic smoke cases, soft-deleted synthetic rows, and rehearsal audit rows. It must never receive PHI. Before any PHI entry, use separate clean PHI production backend, web/static, and database resources with separate production env vars/secrets. Do not reuse the synthetic staging database, the non-PHI prod-rehearsal database, or any database containing synthetic smoke cases/audit rows.

Before the PHI pilot, either move the custom domains to the separate clean PHI production services or create distinct PHI production domains and update Microsoft Entra, backend CORS, web `VITE_API_BASE_URL`, web `VITE_OIDC_REDIRECT_URI`, and CSP `connect-src`. After cutover, rerun production preflight, backend `/health`, web root, Entra login, `/v1/me`, role checks or approved pilot role scope, smoke runner, backup/restore validation, log review, and clean-database checks.

2026-06-01 PHI production cutover status from main `6f51af1a629e66a9371ca46d2bb5eced8891530a`: separate clean PHI production resources now exist and the custom domains have been moved to them. Backend service `clinic-case-manager-sync-backend-phi-production` (`srv-d8es4ahkh4rs73ccgldg`) serves `https://api.cliniccasemanager.app`; web/static service `clinic-case-manager-web-phi-production` (`srv-d8es4b42m8qs7399dp00`) serves `https://www.cliniccasemanager.app`; database `clinic-case-manager-sync-phi-production-db` (`dpg-d8es3142m8qs7399cav0-a`) started clean. Migration job `job-d8es5b1kh4rs73cchkug` succeeded, clean-start verification job `job-d8es8ff40ujc73aqrpl0` proved `total=0`, `active=0`, and `audit=0`, production preflight passed, backend health and web root returned HTTP `200`, live CSP contains only the custom API and Microsoft login origins, and 100 recent backend logs passed the sensitive-pattern review. Follow-up interactive Chrome smoke on the cut-over PHI domains loaded the Microsoft Entra session, dashboard, backend `/v1/me` verified `admin`, backend status was online, and the case list showed `0` open/active cases. Do not enter PHI until owner GO is recorded.

Use `docs/web-sync/phi-production-runbook.md` and `deploy/render/web-sync-phi-production.yaml` for the separate clean PHI production package. Do not use `deploy/render/web-sync-prod-rehearsal.yaml` for PHI.

## Current Clean PHI Production Endpoints

- Production web origin: `https://www.cliniccasemanager.app`
- Apex redirect: `https://cliniccasemanager.app` -> `https://www.cliniccasemanager.app/`
- Production API origin: `https://api.cliniccasemanager.app`
- Microsoft Entra callback: `https://www.cliniccasemanager.app/auth/callback`
- Backend CORS origin: `https://www.cliniccasemanager.app`
- Web `VITE_API_BASE_URL`: `https://api.cliniccasemanager.app`
- Web `VITE_OIDC_REDIRECT_URI`: `https://www.cliniccasemanager.app/auth/callback`
- Web CSP `connect-src`: `'self' https://api.cliniccasemanager.app https://login.microsoftonline.com`

These endpoints now route to the separate clean PHI production services, not the synthetic staging or non-PHI prod-rehearsal stack. PHI entry is still blocked until owner GO and the final PHI pilot gates pass.

## Render Footprint

Live PHI web production does not require every historical Render resource to stay active. Keep only the resources needed for the approved operating scope, and preserve no-secret evidence before pausing or deleting rehearsal resources.

| Resource | Current purpose | Keep for live PHI web? | Notes |
| --- | --- | --- | --- |
| `clinic-case-manager-sync-backend-phi-production` | Clean PHI API backend for `https://api.cliniccasemanager.app` | Yes | Required for web sync production. |
| `clinic-case-manager-web-phi-production` | Clean PHI web/static app for `https://www.cliniccasemanager.app` | Yes | Required for web sync production. |
| `clinic-case-manager-sync-phi-production-db` | Clean PHI production Postgres database | Yes | Required for web sync production; do not merge with rehearsal/staging databases. |
| `clinic-case-manager-ai-proxy` | Optional iOS AI import fallback proxy | Only if AI fallback is in scope | Separate from web sync; keep disabled/unconfigured unless API-key and bearer-token posture are approved. |
| synthetic staging backend/web/database | Historical synthetic staging and token/OIDC smoke proof | No | Deleted on 2026-06-02 after retaining deploy IDs, smoke results, and log-review evidence. |
| prod-rehearsal backend/web/database | Historical non-PHI production rehearsal proof | No | Deleted on 2026-06-02 after retaining evidence. Must not receive PHI or be reused as PHI production. |
| `clinic-case-manager-sync-prod-rehearsal-restore-db` | Historical isolated restore-drill target | No | Deleted on 2026-06-02 after retaining restore evidence; it was never a backup. |

2026-06-02 Render cleanup: the historical Clinic synthetic staging services/database, non-PHI prod-rehearsal services/database, and isolated prod-rehearsal restore database were deleted from Render workspace `My Workspace`. The current Clinic web-sync footprint is the PHI backend, PHI web/static site, PHI database, and optional AI proxy. Public checks after cleanup confirmed `https://api.cliniccasemanager.app/health` returned `ok: true`, `https://www.cliniccasemanager.app` returned HTTP `200`, and the old deleted Render origins returned HTTP `404`.

2026-06-02 owner-approved iPhone sync go-live: production backend env `IPHONE_BIDIRECTIONAL_SYNC_ENABLED=true` was set on `clinic-case-manager-sync-backend-phi-production`. Render deploy `dep-d8fe2tf40ujc738h81r0` went live from main `31620d4f225cfb49ed404a7d09f8ae8bc4883cc7`; API health and web root stayed green; unauthenticated iPhone sync `pull` and `push` returned HTTP `401 authentication_required`, confirming the routes are exposed but still require verified auth. `SEED_SYNTHETIC_DATA=false`, `RUN_MIGRATIONS_ON_START=false`, `OIDC_AUTH_DIAGNOSTICS_ENABLED=false`, and `CORS_ORIGIN=https://www.cliniccasemanager.app` remained in place.

## Render Path

Template: `deploy/render/web-sync-render.yaml`

Production-like non-PHI rehearsal template: `deploy/render/web-sync-prod-rehearsal.yaml`

Rehearsal runbook: `docs/web-sync/prod-rehearsal-runbook.md`

Clean PHI production template: `deploy/render/web-sync-phi-production.yaml`

Clean PHI production runbook: `docs/web-sync/phi-production-runbook.md`

The template provisions:

- Render Postgres
- `clinic-case-manager-sync-backend`
- `clinic-case-manager-web`

The existing root `render.yaml` for the AI proxy is intentionally unchanged.

Before any PHI pilot, run the production-like non-PHI rehearsal with separate Render resources:

- `clinic-case-manager-sync-backend-prod-rehearsal`
- `clinic-case-manager-web-prod-rehearsal`
- `clinic-case-manager-sync-prod-rehearsal-db`

Do not reuse the synthetic staging database or services for this rehearsal. The rehearsal must use OIDC mode with `SYNTHETIC_OIDC_IDP_ENABLED=false`, non-PHI synthetic records only, the production preflight script, backup/restore drill evidence, deployed smoke runner evidence, and log review.

Historical non-PHI prod-rehearsal status, recorded from 2026-05-27 through cleanup on 2026-06-02:

- Separate Render resources were provisioned under the `Clinic Case Manager` project, then deleted on 2026-06-02 after the custom domains were cut over to clean PHI production resources and evidence was retained.
- Backend service: `clinic-case-manager-sync-backend-prod-rehearsal` (`srv-d8bjeo6l51nc73db8i3g`), current origin `https://clinic-case-manager-sync-backend-prod.onrender.com`.
- Web service: `clinic-case-manager-web-prod-rehearsal` (`srv-d8bjeot7vvec739tppsg`), origin `https://clinic-case-manager-web-prod-rehearsal.onrender.com`.
- Database: `clinic-case-manager-sync-prod-rehearsal-db` (`dpg-d8bjdoi8qa3s73cmr8kg-a`).
- Backend deploy `dep-d8bl63bbc2fs738gb4d0` is live from `3c38e88fd528470efc696b26857e42cb8068a926` after the Entra audience correction and diagnostics-off redeploy.
- Web deploy `dep-d8bjvcrbc2fs73eoc0tg` is live from `97db7ea16131994d5a242342407329dbf84e21dc` after a cache-cleared rebuild picked up the corrected backend origin.
- One-off migration job `job-d8bjgipo3t8c73cfu8cg` succeeded; steady-state `RUN_MIGRATIONS_ON_START=false`.
- Production preflight passed with Microsoft Entra OIDC config and no secrets printed.
- Backend health, web root, deployed JS backend-origin check, invalid-token `401`, unauthenticated case-list `401`, and 100-line backend log-pattern review passed.
- Browser-based Microsoft Entra OIDC callback passed after backend `OIDC_AUDIENCE` was corrected to `bbbe8a8e-e6d9-48ad-ab51-4af8ea006b76`; `/v1/me` verified the signed-in rehearsal user as `admin` and the dashboard loaded.
- Follow-up from main `81b8925625d09facdd93b2c409baa6d70e06c829`: Render still had the corrected audience and diagnostics disabled, backend/web health checks passed, browser admin create smoke created one synthetic case with an audit event, and a 100-line backend log review had zero token/PHI pattern hits.
- Follow-up from main `219516564d4b18f745755f4a5494f1493a4fc7dd`: PR #53 added a backend-only gated synthetic cleanup helper, Web Sync CI passed, prod-rehearsal backend deploy `dep-d8c41ni8qa3s73flrtrg` went live, and one-off job `job-d8c437og4nts7386rqfg` soft-deleted the lingering synthetic case through the existing service/audit path. Verification job `job-d8c43pcp3tds73avbv9g` confirmed no active matching synthetic case remained.
- Follow-up from main `76019f372b4aa9cfb9963643be21231cff02d8de`: raw Microsoft Entra device-code sign-in was approved after `Allow public client flows` was enabled, but the token exchange still failed twice with `invalid_client` / `AADSTS7000218`, requiring `client_assertion` or `client_secret`. No access token was returned and no token/env file remained.
- Follow-up from main `e91a55413771c23b99de8562a405f37bda18dfee`: after the Entra app registration was updated with Mobile/Desktop public-client redirect URIs, device-code access-token acquisition succeeded without a client secret. Safe claims matched issuer, audience, `admin` role, and `ClinicCaseManager.Access` scope. Read-only CLI smoke passed, synthetic admin write/conflict/audit/archive smoke passed after explicit non-PHI write confirmation, a final read-only smoke showed `0` active cases, and a 100-line backend log review passed with no token/PHI/payload pattern hits. No local token/env file remained.
- Follow-up from main `e7de12485482af6982ddb6d5e6464d98e19c2ef1`: browser edit/archive failure was reproduced as a backend CORS preflight gap for authenticated write methods. Commit `867bfc2b5420c73ecfcc01dcd169d8cb32a18209` added explicit CORS support for `GET`, `POST`, `PUT`, `DELETE`, and `OPTIONS`, plus regression coverage. Prod-rehearsal backend deploy `dep-d8c52c7avr4c73efpn4g` went live from that commit. Hosted browser UI smoke then passed for synthetic create `201`, edit `200`, archive/soft-delete `200`, `0` active cases afterward, `3` audit events, and `0` browser console issues. A 100-line backend log review passed with no token/PHI/payload pattern hits.
- Follow-up from main `35847f3bd6eb90d84f2f36fcea45f7f4d8f1ca9e`: temporary Entra app-role assignments were used to prove viewer and operator behavior with fresh local device-code access tokens. Viewer read-only smoke passed, and direct synthetic `POST`, `PUT`, and `DELETE` attempts returned HTTP `403`. Operator synthetic write smoke passed for create, update, stale-write `409 sync_conflict`, and audit lookup, while direct archive returned HTTP `403`. The account was returned to `admin`, admin cleanup soft-deleted the operator-created synthetic case, active cases returned to `0`, and a 100-line backend log review passed with no token/PHI/payload pattern hits. Local smoke env, Graph token, and device-code files were deleted.
- Follow-up from main `9dfb2c01fde72fb4037c157f353b5d60f2732410`: actual isolated Render restore evidence passed. Render PITR restored source database `clinic-case-manager-sync-prod-rehearsal-db` (`dpg-d8bjdoi8qa3s73cmr8kg-a`) into isolated restore database `clinic-case-manager-sync-prod-rehearsal-restore-db` (`dpg-d8c5t2vavr4c73egndo0-a`) at restore time `2026-05-28T15:10:00Z`. Source/restored counts matched: `total=7`, `active=0`, `soft_deleted=7`, sample `stable_id=1a6c97f8-aef0-48dd-b94a-0d5050a29031`, and `audit=18`. Restore duration to available was approximately 2.5 minutes, followed by a successful compare job. A temporary Render API key env var used only by the compare job was deleted and verified absent. Post-restore log review passed.
- Follow-up from main `31a439abb793c3db0ccd0d3bab732ffad2b485be`: custom-domain OIDC smoke passed on the non-PHI rehearsal stack. Chrome confirmed the working browser origin as `https://www.cliniccasemanager.app`; the dashboard loaded as `verified Entra admin-role user` with role `admin`, backend online, and `0` open cases. Backend custom-domain health `https://api.cliniccasemanager.app/health` returned HTTP `200`. Render env confirmed `CORS_ORIGIN=https://www.cliniccasemanager.app`, `VITE_API_BASE_URL=https://api.cliniccasemanager.app`, and `VITE_OIDC_REDIRECT_URI=https://www.cliniccasemanager.app/auth/callback`; this is the Entra callback URL used for the working login. At that time, the deployed CSP still included the backend Render service origin fallback. That fallback was removed by the later custom-domain cutover follow-up below. Browser CORS preflight from `https://www.cliniccasemanager.app` to `https://api.cliniccasemanager.app/v1/me` returned HTTP `204` and allowed `GET, POST, PUT, DELETE, OPTIONS`.
- Follow-up from main `00858cac7bead0eb610eff59631e8af6faec1434`: custom-domain cutover hardening chose `https://www.cliniccasemanager.app` as the canonical web origin and `https://api.cliniccasemanager.app` as the backend API origin. The Render Blueprints now use the custom API origin in web CSP `connect-src` and remove the Render backend service-origin fallback from the desired cutover config. The prod-rehearsal Blueprint also pins backend CORS and the web OIDC callback to the `www` origin.
- Follow-up from main `7faec3493dd3cc69e58fa20864dd3bd7982f306c`: PR #61 was merged and the prod-rehearsal web service was redeployed from that merge commit. Live custom-domain smoke passed at `https://www.cliniccasemanager.app` with Microsoft Entra login, backend-confirmed `admin` role through `/v1/me`, backend online, and `0` active cases. `https://api.cliniccasemanager.app/health` returned `ok: true`. Browser console review found no CSP or CORS warnings/errors. Live CSP `connect-src` is now exactly `'self' https://api.cliniccasemanager.app https://login.microsoftonline.com` and no longer includes the old Render backend service origin.
- Follow-up from main `8cc58b83699cde7128909dfffa14b577159fb014`: PR #65 was merged and deployed to prod rehearsal for the disabled-by-default iPhone backup import bridge. Backend deploy `dep-d8cbh6v7f7vs73d2qkpg`, web deploy `dep-d8cbh76l51nc739o2b70`, and migration job `job-d8cbhqek1jcs738ppbv0` completed. Hosted import API smoke used a temporary token-mode admin window with a fresh uncommitted token and an in-memory synthetic two-record backup fixture: dry-run reported two new cases and committed nothing, commit imported two cases and produced metadata-only import audit events, repeated import reported both records unchanged with no duplicates, and admin cleanup soft-deleted both imported cases. Active cases returned to `0`. The backend was restored to OIDC mode with `IPHONE_BACKUP_IMPORT_ENABLED=false` and no `SYNC_API_TOKEN`; restore deploy `dep-d8cbqbkua31s73at1of0` went live, invalid-token `/v1/me` returned HTTP `401`, and a 100-line backend log review passed with no token/PHI/payload pattern hits. Browser file-picker import smoke remains blocked by Codex Chrome Extension file-upload permissions, so this is backend API proof only.
- Follow-up from main `bf92b653b17215e3f918e188aa36dffb97a58da6`: repeatable hosted import proof now uses `npm run smoke:iphone-import` with an untracked env file and synthetic `.ccmbackup` fixture. Temporary token-mode admin import deploy `dep-d8cdc16gvqtc7383vgo0` went live, the runner was patched to avoid sending JSON content type on empty cleanup `DELETE` requests, and a fresh synthetic two-record fixture passed health, dry-run, commit, case-list verification, idempotent re-import, metadata-only audit lookup, cleanup archive, and final active case count `0`. Restore deploy `dep-d8cdeh68bjmc73c24rr0` returned the backend to OIDC/import-disabled state, `SYNC_API_TOKEN` was removed from Render, backend health stayed green, local token/env/fixture files were deleted, and a 100-entry backend log review passed with no token/PHI/payload pattern hits.
- Follow-up from 2026-06-02: historical synthetic staging, prod-rehearsal, and restore-drill Render resources were deleted. Retain the evidence above for audit purposes only; do not attempt to route PHI or future smoke tests through those deleted resource names.

## Required Production Inputs

Backend:

- Separate PHI production backend service; do not reuse `clinic-case-manager-sync-backend-prod-rehearsal`.
- Separate clean PHI production database; do not reuse `clinic-case-manager-sync-prod-rehearsal-db`, the restore database, synthetic staging DB, or any DB containing synthetic smoke rows/audit rows.
- `DATABASE_URL`: Render-managed Postgres connection string or equivalent
- `AUTH_MODE=oidc` for staff PHI access
- `OIDC_ISSUER`: approved identity provider issuer; must be HTTPS in production
- `OIDC_AUDIENCE`: backend API audience expected in staff tokens
- `OIDC_JWKS_URL`: HTTPS JWKS endpoint for signature verification
- `OIDC_USER_ID_CLAIM`: defaults to `sub`
- `OIDC_EMAIL_CLAIM`: defaults to `email`
- `OIDC_ROLE_CLAIM`: defaults to `ccm_role`; must map to `viewer`, `operator`, or `admin`
- `OIDC_MFA_CLAIM`: optional verified token claim for MFA assurance
- `OIDC_REQUIRED_MFA_VALUE`: required whenever `OIDC_MFA_CLAIM` is set; backend startup must fail unless the required value is configured, and tokens must exactly match that value
- `OIDC_AUTH_DIAGNOSTICS_ENABLED=false`: PHI production must keep diagnostic auth rejection reasons disabled; use only temporarily in non-PHI rehearsal troubleshooting
- `SYNC_API_TOKEN`: only when `AUTH_MODE=token`; stored as a Render secret, at least 24 characters
- `SYNC_API_ROLE`: token-mode server-side role, default `viewer`; use the least privileged role possible
- `SYNC_API_ACTOR_ID`: token-mode server-side audit actor
- `CORS_ORIGIN`: deployed web app origin
- `DEV_AUTH_ENABLED=false`
- `NODE_ENV=production`
- `RUN_MIGRATIONS_ON_START=true` for first deploy, then review before leaving enabled
- `ALLOW_AUTO_MIGRATIONS=true`: preflight-only acknowledgement required if `RUN_MIGRATIONS_ON_START=true`; prefer leaving auto migrations off after the first approved deploy
- `SEED_SYNTHETIC_DATA=false`
- `LAB_WORKLOG_SYNC_ENABLED=false` unless a separate owner-approved lab row window exists
- `LAB_WORKLOG_IMPORT_ENABLED=false` unless a separate owner-approved lab row window exists
- `LAB_WORKLOG_IMPORT_SESSION_ENABLED=false` unless a separate owner-approved lab row window exists
- `LAB_WORKLOG_OWNER_APPROVED_WINDOW=true` only for a separate, scope-specific lab row sync/import window

Web:

- Separate PHI production web/static service; do not reuse `clinic-case-manager-web-prod-rehearsal` for PHI entry unless it is rebuilt as the approved clean PHI production service and disconnected from the rehearsal database.
- `VITE_API_BASE_URL`: deployed backend origin, currently `https://api.cliniccasemanager.app`
- `VITE_DEV_AUTH_ENABLED=false`
- `VITE_AUTH_MODE=oidc` for staff PHI access
- `VITE_OIDC_AUTHORITY`: approved identity provider authority
- `VITE_OIDC_CLIENT_ID`: web application client ID
- `VITE_OIDC_REDIRECT_URI`: deployed web callback URL, currently `https://www.cliniccasemanager.app/auth/callback`
- `VITE_OIDC_SCOPE`: defaults to `openid profile email`
- `VITE_OIDC_AUDIENCE`: set if the provider requires an audience request parameter
- `VITE_CDL_LIVE_REFRESH_INTERVAL_MS`: optional web polling interval for signed-in CDL case refresh; defaults to `30000`, and `0` or `false` disables automatic polling while keeping manual `Refresh now` available.
- CSP `connect-src`: must include only the deployed backend origin and the approved OIDC authority/JWKS/token/userinfo origins. Current custom-domain value: `'self' https://api.cliniccasemanager.app https://login.microsoftonline.com`. Do not use `*`, `unsafe-inline`, or `unsafe-eval`.
- Docker/nginx deployments can set `CSP_CONNECT_SRC` at container build/runtime, for example `https://api.example.invalid https://idp.example.invalid`.
- Docker/nginx deployments default `CSP_FRAME_SRC` to `'none'`; change it only if the approved IdP requires framed silent-renew behavior and the risk is reviewed.
- Render static deployments use literal `headers` values in `deploy/render/web-sync-render.yaml`; replace the synthetic staging backend/IdP origin in the CSP with the approved production backend and IdP origins before any PHI pilot. For preflight, set `CSP_CONNECT_SRC` in the local untracked env file to mirror the deployed CSP `connect-src` value.

Auth and access:

- owner-approved identity provider or access gateway
- provider-specific OIDC setup completed from `docs/web-sync/production-oidc-provider-setup.md`
- MFA policy
- role mapping for `viewer`, `operator`, and `admin`
- no reliance on browser-controlled `X-User-Role` or `X-User-Id` headers; production token mode ignores them
- OIDC mode must derive actor ID and role from verified JWT claims through backend `/v1/me`
- token mode is limited to synthetic staging or narrow service use, not routine staff PHI access
- documented staff onboarding/offboarding
- server-side authorization verified through backend tests

Compliance:

- signed BAA/HIPAA-capable confirmation for hosting, database, logs, backups, auth, and any connected processor
- encryption at rest and in transit confirmed
- production logging reviewed for PHI redaction
- retention and backup policies approved
- static web security headers confirmed on the deployed web origin:
  - `Content-Security-Policy`
  - `X-Content-Type-Options: nosniff`
  - `Referrer-Policy: no-referrer`
  - `Permissions-Policy`
  - `X-Frame-Options: DENY` or equivalent `frame-ancestors 'none'`
  - `Cache-Control` freshness for the SPA shell and immutable caching for hashed static assets where supported

## PHI Production Preflight

Before creating or updating any PHI production Render services, run the no-secret preflight against a local untracked env file that mirrors the intended production settings. Run it again after the custom-domain cutover to the separate clean PHI production services.

```powershell
cd sync-backend
npm run preflight:production -- --env-file ..\.env.production-web-sync.local
```

The env file must stay local and untracked. It can contain secret values from the production secret manager because the script prints only variable names, clear remediation text, and safe hostnames. It must not be committed. When `--env-file` is supplied, the file is treated as the source of truth and overrides same-named ambient shell variables so local developer settings cannot mask unsafe production settings captured in the file.

Expected behavior:

- A safe PHI production OIDC configuration prints `PASS`.
- Token mode, dev auth, synthetic IdP, synthetic seed data, broad or localhost CORS, missing OIDC values, missing MFA requirement, unacknowledged automatic migrations, redirect URIs outside the web origin, and missing CSP backend/IdP origins print `FAIL`.
- Failed output names the variable to fix but does not echo `DATABASE_URL`, client IDs, tokens, or other secret values.

## PHI Production Resource Gate

After the general production preflight, hosted smoke, restore proof, log review, and owner evidence review are complete, run the separate PHI production resource gate as the final no-secret GO record:

```powershell
cd sync-backend
npm run preflight:phi-production -- --env-file ..\.env.phi-production.local
```

The untracked env file must describe the final PHI production resources and confirmations, not the non-PHI prod-rehearsal resources. Required values include:

```text
PHI_PRODUCTION_RESOURCE_CONFIRMATION=true
PHI_OWNER_GO_NO_GO_CONFIRMED=true
PHI_VENDOR_BAA_CONFIRMED=true
PHI_BACKUP_RESTORE_CONFIRMED=true
PHI_LOG_REVIEW_CONFIRMED=true
PHI_DATABASE_CLEAN_START_CONFIRMED=true
PHI_DATABASE_HAS_NO_SYNTHETIC_REHEARSAL_ROWS=true
PHI_DATABASE_HAS_NO_REHEARSAL_AUDIT_ROWS=true
IPHONE_SYNC_ENABLED=false
IPHONE_BIDIRECTIONAL_SYNC_ENABLED=false
LAB_WORKLOG_SYNC_ENABLED=false
LAB_WORKLOG_IMPORT_ENABLED=false
LAB_WORKLOG_IMPORT_SESSION_ENABLED=false
PHI_BACKEND_SERVICE_NAME=<separate PHI backend service name>
PHI_WEB_SERVICE_NAME=<separate PHI web/static service name>
PHI_DATABASE_NAME=<separate clean PHI database name>
PHI_BACKEND_ORIGIN=<PHI backend origin>
PHI_WEB_ORIGIN=<PHI web origin>
PHI_API_ORIGIN=<PHI API origin>
PHI_API_ORIGIN_POINTS_TO_PHI_BACKEND=true
PHI_CORS_ORIGIN=<PHI web origin>
PHI_ENTRA_REDIRECT_URI=<PHI web origin>/auth/callback
AUTH_MODE=oidc
DEV_AUTH_ENABLED=false
SYNTHETIC_OIDC_IDP_ENABLED=false
OIDC_AUTH_DIAGNOSTICS_ENABLED=false
SEED_SYNTHETIC_DATA=false
RUN_MIGRATIONS_ON_START=false
```

Owner data-classification option (`CCM_DATA_CLASSIFICATION=owner_determined_not_phi`): this records the owner's own Nov 24, 2026 determination that CCM is not PHI. It is not a BAA attestation. Instead of `PHI_PRODUCTION_RESOURCE_CONFIRMATION`, `PHI_OWNER_GO_NO_GO_CONFIRMED`, `PHI_VENDOR_BAA_CONFIRMED`, `PHI_BACKUP_RESTORE_CONFIRMED`, and `PHI_LOG_REVIEW_CONFIRMED`, the file then sets the lines below, with `PHI_VENDOR_BAA_CONFIRMED` absent or an explicit false value (`false`, `0`, `no`, or `off`; `false` is recommended); an empty or blank value fails. All other values above are unchanged, and the gate must still print `PASS`. The gate prints that the record is valid and its date, never the record's source text.

```text
CCM_DATA_CLASSIFICATION=owner_determined_not_phi
CCM_DATA_CLASSIFICATION_RECORD=2026-11-24:<where the determination is recorded, 10-160 plain characters, no leading or trailing space, no mention of a BAA, business associate, or HIPAA>
CCM_PRODUCTION_RESOURCE_CONFIRMED=true
CCM_OWNER_GO_NO_GO_CONFIRMED=true
CCM_BACKUP_RESTORE_CONFIRMED=true
CCM_LOG_REVIEW_CONFIRMED=true
```

The gate fails if any target service, database, or origin still references `prod-rehearsal`, `rehearsal`, `synthetic`, `synthetic-staging`, `staging`, `test`, or `dev`, if it matches known non-PHI resource names, if any PHI origin uses localhost or loopback, or if the Entra redirect URI is not exactly `<PHI web origin>/auth/callback`. It also fails if any `LAB_WORKLOG_*` runtime flag is not explicitly false unless `LAB_WORKLOG_OWNER_APPROVED_WINDOW=true` records a separate owner-approved lab row sync/import window for this exact backend/account/device scope. `PHI_API_ORIGIN_POINTS_TO_PHI_BACKEND=true` is the operator confirmation that the configured API origin is already cut over to the separate clean PHI backend service, not the rehearsal backend. If `RUN_MIGRATIONS_ON_START=true` is needed for a specific first PHI production deploy, add `PHI_AUTO_MIGRATIONS_APPROVED_FOR_THIS_DEPLOY=true` only for that approved migration window and record the reason.

Do not proceed to PHI smoke or PHI data entry unless this gate prints `Status: PASS`. It prints only safe service names, hostnames, variable names, and remediation text; it must not print tokens, JWTs, database URLs, connection strings, client secrets, or authorization headers.

## iPhone Backup Import Gate

The one-time iPhone backup import bridge is documented in `docs/web-sync/iphone-backup-import.md`. It imports an exported `.ccmbackup` package folder, or `metadata.json` from that package, into the web backend. It is not live iPhone sync and does not change data on the iPhone.

Non-PHI prod-rehearsal evidence from main `8cc58b83699cde7128909dfffa14b577159fb014` proves the hosted backend API path with a synthetic two-record metadata fixture: dry-run, commit, idempotent re-import, metadata-only audit lookup, soft-delete cleanup, active cases returning to `0`, OIDC/import-disabled restoration, temporary token removal, and backend log review all passed. This evidence does not approve real clinic backup import and does not replace a final browser/operator import window in the separate clean PHI production stack.

Non-PHI prod-rehearsal evidence from main `8c376074ffe5c5e3c7d5494ae39674ea5598172b` also proves the one-time upload session path. The hosted runner uploaded a synthetic `.ccmbackup` package through `X-Import-Session-Code`, dry-run and commit each found two new synthetic records, reuse of the same session code was rejected with HTTP `409`, audit metadata covered both records, admin cleanup soft-deleted both records, final active case count returned to `0`, backend/web health stayed green after final restore, and a 100-entry backend log review found no token/auth/JWT/database URL/session-code/patient identifier/raw payload pattern hits. The session code and temporary admin token were local-only and not recorded.

For repeatable hosted import proof, use the synthetic `.ccmbackup` smoke runner with an untracked env file:

```powershell
cd sync-backend
npm run smoke:iphone-import -- --env-file ..\.env.iphone-import-smoke.local --fixture-dir ..\SyntheticSmoke.ccmbackup
```

Before running it, enable the import flag only for the approved non-PHI smoke window and use a temporary admin token. After it passes or fails, restore `AUTH_MODE=oidc`, `IPHONE_BACKUP_IMPORT_ENABLED=false`, and `OIDC_AUTH_DIAGNOSTICS_ENABLED=false`, then redeploy and review logs.

For one-time import session proof, create a session from the admin import page or API and add `IMPORT_SMOKE_SESSION_ID` plus `IMPORT_SMOKE_SESSION_CODE` to the untracked smoke env file. The runner then uploads through `X-Import-Session-Code`; the temporary admin token is used only for verification and cleanup.

For a phone-side import, use the iPhone Settings -> Data backup -> Upload backup to web screen during the approved import window. The operator enters the approved backend API URL, session ID, and one-time code, previews the upload counts, then commits. The iPhone upload client sends a metadata-only CDL case export, does not stage photo attachments or unrelated backup entities, currently allows only `https://api.cliniccasemanager.app`, blocks redirects, and rejects unapproved HTTP/private/local/reserved backend targets. The one-time code must not be stored after commit, and the temporary local export directory must be cleaned up after each upload attempt. Use `docs/web-sync/iphone-device-upload-smoke.md` for the owner-run non-PHI physical iPhone smoke before any real import window. As of 2026-05-29, that physical iPhone smoke is still pending owner/device availability; keep `IPHONE_BACKUP_IMPORT_ENABLED=false` and `IPHONE_IMPORT_SESSION_ENABLED=false` until the owner is ready to immediately run the non-PHI preview/commit test.

Keep the import disabled unless the owner has approved a specific local/synthetic test or a specific PHI production import window:

```text
IPHONE_BACKUP_IMPORT_ENABLED=false
IPHONE_IMPORT_SESSION_ENABLED=false
```

For any approved real clinic import, all of these must be true before enabling the flag:

- Separate clean PHI production resources exist and the PHI production resource gate has passed.
- Owner has signed the PHI go/no-go package and has separately approved the iPhone backup import window.
- A fresh iPhone `.ccmbackup` exists and is preserved outside git.
- `REQUEST_BODY_LIMIT_BYTES` is at least as large as `IPHONE_BACKUP_IMPORT_MAX_BYTES`.
- `IPHONE_IMPORT_SESSION_ENABLED=true` is enabled only if the owner approved one-time code upload for the import window.
- `IPHONE_SYNC_ENABLED=false`; this import does not enable ongoing sync.
- The admin dry-run summary is reviewed before commit.
- Import audit events are checked after commit.
- Backend and browser logs are reviewed after import.
- `IPHONE_BACKUP_IMPORT_ENABLED` is turned off again after the approved import window unless the owner explicitly approves keeping it enabled.
- `IPHONE_IMPORT_SESSION_ENABLED` is turned off again after the approved import window.

Do not commit backup files, `metadata.json`, screenshots, tokens, raw import payloads, OCR text, notes, attachments, or logs.

## Bidirectional iPhone Sync API Gate

The backend includes a disabled-by-default CDL case sync API foundation for iPhone two-way sync. The iPhone app now ships the live client controls in normal builds: DTOs, approved-host API request construction, a Keychain-backed Settings -> Web Sync connection screen, Microsoft Entra device-code sign-in, a backend/account-scoped local sync state store, a payload-free local change ledger, foreground retry metadata, a pulled-change apply planner, a pulled-case mapper, an isolated SwiftData insert/update/archive apply service, an isolated pull-only apply workflow, an isolated two-way workflow wrapper, manual Settings preview/sync/retry action wiring, foreground/background refresh bridges, foreground server-change refresh polling, a manual `Pending Sync Review` conflict resolution section, a persisted `Foreground Auto-Sync` setting that defaults Off, plus separate persisted `Background Web Refresh` and `Background Upload Pending Changes` settings that also default Off. The phone remains paused by default and cannot sync until the operator signs in or saves a session token, `/v1/me` verifies the backend actor, the phone is resumed, the current iPhone/backend target is explicitly approved, and the backend has `IPHONE_BIDIRECTIONAL_SYNC_ENABLED=true`. The client uses the ledger and sync projection fingerprints to push only dirty local upserts, dirty local archives, or explicit retry items, reports scanned/prepared/unchanged-not-sent counts, stores separate iPhone-only field fingerprints, filters local rows that cannot satisfy the backend contract, emits soft-delete archive changes for previously synced rows missing locally only when the caller explicitly provides a complete local snapshot or a tracked local archive is recorded, keeps conflicted/rejected rows pending with safe reason text, classifies pulled cases/tombstones as insert/update/archive/no-op/conflict before any local write path is allowed, maps and applies planned inserts/updates without erasing iPhone-only notes/attachments/raw OCR/handoff fields, applies backend tombstones only for previously tracked rows that are already absent locally or still match the last synced sync-projection and iPhone-only field fingerprints and contain no iPhone-only payload values, backfills missing legacy iPhone-only fingerprints while allowing empty local-only projections to proceed and keeping payload-bearing tombstones pending, rechecks current sync fingerprints before update apply and both sync/local-only fingerprints before archive apply, limits a single push request to the backend default batch size of `100`, and refuses to push or advance the stored pull cursor while pulled backend changes, additional pull pages, skipped archives, or push conflicts are pending local apply. First sync for an approved backend/account can still prepare existing unsynced local rows; later local save/receive/import/archive paths mark only the touched stable ID dirty, and a later sync with no local edits reports rows as unchanged and sends zero local case changes. The two-way workflow runs pull-apply before push, treats additional pull pages (`hasMore=true`) as pending before push and after accepted push follow-up pulls, and skips local pushes if the pre-push pull sees new pending server work. While the app is active and `Foreground Auto-Sync` is on, a foreground refresh scheduler also runs pull-only server-change checks about once per minute and skips instead of overlapping manual sync or the local-change auto-runner. When iOS grants a background refresh window and `Background Web Refresh` is on, the app runs the pull/apply workflow. A separate `Background Upload Pending Changes` setting may retry only due, retriable changes already recorded in the local change ledger after one approved manual or foreground sync baseline; it never performs first sync, never fetches the full local CDL case list, and never infers missing-row archives from a complete local snapshot. Retryable local-change failures stay queued with deterministic backoff and a manual `Retry Pending Changes` action; non-retryable conflict/rejection/permission/target/payload failures stay pending for operator review. Manual and automatic sync can refresh a saved Entra access token from the Keychain refresh session. Settings shows the latest foreground/background-refresh check result and retry queue using only timing, safe skip/failure text, trigger class, retry count, next retry time, safe retry category, and count-style summary values; it does not store tokens, notes, OCR, attachments, hidden backend fields, or raw case payload values. Pending conflict items may include safe changed field names, but never field values. The conflict review screen lets the operator explicitly choose `Use iPhone Version`, `Use Web Version`, or `Leave Unresolved`; local-wins pushes only the selected case/change with the latest known server version, and server-wins applies a freshly pulled web case or tombstone locally. True continuous background service behavior, broad background push beyond due ledger retries, and full web/iPhone feature parity still remain separate follow-up gates, so this CDL sync client does not make the entire web app fully feature-parity complete by itself.

The web app also has a read-only live refresh layer for CDL views. Signed-in visible tabs poll existing read endpoints on a default 30-second interval, refresh dashboard/list/detail data when safe, expose last-refresh/manual-refresh/status copy, pause while hidden, and show an update-available warning instead of overwriting dirty forms. This is web polling only and does not add backend write behavior, WebSockets, browser push, or iPhone sync enablement.

The web and iPhone app now expose per-case sync trust signals without changing sync mutation behavior. The iPhone derives case status from the existing sidecar state/change ledger and shows `Web Sync Status` on CDL case detail, plus compact list badges for known synced/pending/review states. The web detail `Sync / Activity` section uses existing metadata-only audit lookup to show safe action labels, source labels, actor role, timestamps, changed field names, sync version, and archive state. It must not show raw old/new values, backend payload JSON, tokens, account identifiers, screenshots, or raw logs.

The iOS unit suite includes a non-PHI automated bidirectional sync contract smoke harness. It uses the real iPhone two-way workflow with an in-memory synthetic local case and a fake backend that follows the pull/push contract. The harness proves local push acceptance, web-side update pull/apply, concurrent edit conflict recording, backend tombstone archive apply, per-case status updates, and metadata-only activity summaries without requiring a physical iPhone or uploading real clinic data. This is CI contract proof only; it does not replace physical-device smoke before an approved sync pilot.

`Preview Sync` may run without target approval because it counts prepared local changes without pushing local payloads. `Sync Now` and foreground auto-sync require explicit approval for the current iPhone/backend target before they can scan local CDL rows and push ledger-prepared changes. `Foreground Auto-Sync` also requires its own Settings toggle; it defaults Off, schedules debounced foreground runs after local CDL save/receive/import/archive actions, and checks for backend CDL changes through a pull-only foreground refresh loop while the app is open. Turning the toggle off cancels both pending local-change-triggered runs and foreground refresh polling without disabling manual `Sync Now`. `Background Web Refresh` is separate, defaults Off, requires the same sign-in/resume/target-approval/pending-review gates, and is pull-only when iOS allows it. `Background Upload Pending Changes` is also separate, defaults Off, requires the same safety gates, and can only retry already tracked due ledger changes after one approved manual or foreground sync baseline; it cannot do first sync or scan the complete local case list. First sync for an approved backend/account can still prepare existing unsynced local rows through foreground/manual paths. Do not grant that approval for the non-PHI rehearsal backend from a phone that contains real clinic data; use a synthetic-only device data set or a separate clean PHI production backend after owner signoff.

Settings -> Web Sync also includes `Run Synthetic Sync Smoke` for the first live iPhone/backend proof. It creates only `SYNTHETIC, S9701` / `SYNC-SMOKE-S9701`, pushes through the real sync API, pulls it back, archives it, and reports counts. It does not read the phone's local CDL case list and does not upload real local case payloads. Use this before any full local `Sync Now` test. Hosted physical-device evidence is still required before PHI sync approval: enable `IPHONE_BIDIRECTIONAL_SYNC_ENABLED=true` only for a time-boxed non-PHI smoke window, run the synthetic smoke, verify active cases return to `0`, review backend logs, and return the backend flag to `false`.

As of 2026-06-01, the first physical iPhone synthetic sync smoke passed against the non-PHI prod-rehearsal backend. The owner signed in with Microsoft Entra, the backend `IPHONE_BIDIRECTIONAL_SYNC_ENABLED` gate was opened only for the smoke window, and Settings -> Web Sync -> `Run Synthetic Sync Smoke` reported `pushed=1`, `pulled=1`, `archived=1`, `conflicts=0`, `rejected=0`, and `cleanup=complete`. Follow-up verification confirmed `0` active cases, metadata-only `iphone_sync_*` audit activity, no token/PHI/payload log-pattern hits, and the backend was returned to `IPHONE_BIDIRECTIONAL_SYNC_ENABLED=false`, `RUN_MIGRATIONS_ON_START=false`, and `OIDC_AUTH_DIAGNOSTICS_ENABLED=false`. This proves the non-PHI iPhone/backend synthetic path only; do not use the non-PHI prod-rehearsal backend for real clinic phone data.

As of 2026-06-02, the owner approved production iPhone two-way sync on the clean PHI backend, and `IPHONE_BIDIRECTIONAL_SYNC_ENABLED=true` is live there. The phone still does not sync automatically merely because the backend gate is on: each iPhone must be signed in, saved, resumed, and explicitly approved for the current backend/account; foreground auto-sync, background web refresh, and background upload retry remain device-side toggles controlled from Settings.

Use these default/rollback values whenever an owner-approved iPhone sync window is not active. The current 2026-06-02 clean PHI production state intentionally differs for the backend API gate because the owner approved `IPHONE_BIDIRECTIONAL_SYNC_ENABLED=true`:

```text
IPHONE_BIDIRECTIONAL_SYNC_ENABLED=false
IPHONE_BIDIRECTIONAL_SYNC_MAX_BATCH=100
IPHONE_BIDIRECTIONAL_SYNC_MAX_BYTES=1048576
IPHONE_SYNC_ENABLED=false
```

Confirm the foreground auto-runner, foreground pull-only web refresh, best-effort background pull refresh, and best-effort Background Upload Pending Changes remain paused until the owner intentionally signs in or saves a token/account, resumes sync, approves the current iPhone/backend target, enables the relevant Settings toggle (`Foreground Auto-Sync` for foreground two-way/foreground pull refresh, `Background Web Refresh` for background pull-only, `Background Upload Pending Changes` for due retriable ledger-only uploads after a baseline), and the backend sync flag is enabled. They must skip instead of making network calls when the setting is off, target approval is missing, stored pending review items exist, or another sync is already running. Background Upload Pending Changes must require a prior successful manual or foreground baseline and must not perform first sync, scan all local CDL cases, or infer archives from missing local rows. Settings must show only payload-free foreground/background status details. If pending conflicts exist, resolve them manually in `Settings -> Web Sync -> Pending Sync Review`; there is no automatic local-or-web overwrite.

Pilot Entra sign-in uses Microsoft device-code flow with `openid profile email offline_access` and `ClinicCaseManager.Access`. It must not use a client secret, must store access/refresh tokens only in Keychain, and must not print or commit tokens. The manual token field is an advanced fallback only, not the preferred owner pilot setup.

Use the standard `Build iOS IPA (unsigned)` workflow artifact for device testing. The old pilot-only workflow input has been removed because the phone-side controls are now present in the normal build; backend sync remains off unless `IPHONE_BIDIRECTIONAL_SYNC_ENABLED=true`.

When enabled in an approved non-PHI test, the sync API exposes:

- `POST /v1/sync/cdl-cases/pull` for viewer-or-higher pull of active cases and tombstones after an opaque cursor.
- `POST /v1/sync/cdl-cases/push` accepts `upsert` changes from operators and admins. Only admins can push an archive. An operator's archive push returns `insufficient_role`.
- Metadata-only audit actions: `iphone_sync_pull`, `iphone_sync_push`, `iphone_sync_conflict`, and `iphone_sync_archive`.

The current synced CDL case field set includes the first expanded operational scalar batch: `digitalCase`, `deliveryMode`, `shipDate`, `estimatedArrivalAtCdl`, and `nextWalkoverDate`, in addition to the earlier dashboard fields. These fields are available in the web case detail/create/edit UI, the backend API/database, backup import mapping, and the iPhone sync DTO/apply path. They are safe scalar workflow fields; attachments, images, labels/display aliases, free-text notes, raw OCR/charting text, handoff notes/proof attachments, report/PDF payloads, AI prompts/responses, Google Sheets state, audit records, and unrelated app entities remain excluded from sync until separately reviewed.

Before any real iPhone two-way PHI pilot, require follow-up iOS PRs proving owner-approved pilot gate enablement on a physical device, explicit sync target approval behavior, physical-device conflict resolution smoke, offline retry behavior, physical-device status transitions for synced/pending/retry/review states, physical-device no-network-when-disabled proof, backup/restore rollback, and logs/audit review. The web app parity goal remains broader than CDL case sync and should be sequenced through owner-approved workflow PRs.

## Deployed Smoke Test Runner

After preflight passes and before any PHI pilot, run the deployed smoke runner with an untracked env file. The runner prints only safe hostnames, endpoint names, counts, and PASS/FAIL status. It must not print bearer tokens, OIDC access tokens, raw JWTs, database URLs, patient identifiers, screenshots, or raw case payloads.

Example read-only env file:

```text
SMOKE_WEB_URL=https://<web-origin>
SMOKE_BACKEND_URL=https://<backend-origin>
SMOKE_EXPECTED_AUTH_MODE=oidc
SMOKE_OIDC_ACCESS_TOKEN=<temporary access token from approved IdP>
SMOKE_EXPECTED_ROLE=viewer
SMOKE_SKIP_WRITE_TESTS=true
SMOKE_EXPECT_SYNTHETIC_ONLY=true
```

For token-mode synthetic staging only, use `SMOKE_EXPECTED_AUTH_MODE=token` and `SMOKE_API_TOKEN=<temporary staging token>` instead of `SMOKE_OIDC_ACCESS_TOKEN`.

Run from `sync-backend`:

```powershell
npm run smoke:production -- --env-file ..\.env.production-web-sync-smoke.local
```

For synthetic write smoke only, add all of these to an isolated synthetic/staging/test/dev target:

```text
SMOKE_SKIP_WRITE_TESTS=false
SMOKE_ALLOW_SYNTHETIC_WRITE_TESTS=true
SMOKE_EXPECT_SYNTHETIC_ONLY=true
SMOKE_EXPECTED_ROLE=operator
```

Use `SMOKE_EXPECTED_ROLE=admin` only when intentionally testing archive/soft-delete cleanup. If a temporary operator/admin token or role assignment is used for smoke, rotate the token or remove elevated access immediately after the smoke run.

The smoke runner verifies:

- Backend `GET /health`.
- Web root HTTP `200`.
- Authenticated `GET /v1/me` with expected `authMode` and optional role.
- Authenticated case list without printing payloads.
- Invalid token returns HTTP `401`.
- OIDC browser-supplied `X-User-Role` / `X-User-Id` headers do not alter `/v1/me`.
- Optional synthetic create/update/stale-write `409 sync_conflict`/audit checks when explicitly enabled.

Wrong issuer and wrong audience checks remain provider-specific manual IdP checks unless a safe staging token source is available. Do not paste or commit tokens while performing those checks.

## Migration and Seed Commands

Local:

```powershell
cd sync-backend
npm run migrate
npm run seed
```

Production:

- Run migrations against the production database after confirming backup/snapshot settings.
- Do not run the synthetic seed against a database that will contain production PHI unless it is a clearly isolated demo tenant.
- Complete the database backup/restore and migration rollback drill in `docs/web-sync/database-backup-restore-drill.md` before PHI go-live.
- Record the approved RPO, RTO, restore operator, backup ID, and owner signoff from the drill.

Local synthetic drill dry run:

```powershell
cd sync-backend
$env:ALLOW_SYNTHETIC_DB_DRILL="true"
$env:NODE_ENV="development"
$env:DATABASE_URL="postgres://localhost:5433/ccm_sync_dev"
npm run drill:db-restore -- --dry-run
```

Do not run the drill against a production or Render staging database unless it is explicitly isolated, synthetic/non-PHI, and approved for that drill.

## Smoke Tests

Use synthetic records only:

1. Confirm the target is the separate clean PHI production stack, not the non-PHI prod-rehearsal stack.
2. Confirm the PHI production database starts clean or contains only owner-approved pilot seed state.
3. Confirm no synthetic rehearsal cases, soft-deleted synthetic smoke rows, or rehearsal audit rows are present.
4. `GET /health` returns `ok: true`.
5. Viewer can list and open synthetic CDL cases.
6. Viewer cannot create/edit/archive.
7. Operator can create and edit a synthetic case.
8. Admin can soft delete/archive a synthetic case.
9. Stale update returns HTTP `409` with `sync_conflict`.
10. Audit event exists with changed field names only.
11. Browser console has no PHI/token output.
12. Browser devtools reports no CSP violations during OIDC login, `/auth/callback`, dashboard load, case detail open, create/edit, and logout.
13. HTTP response headers on the web root include CSP, `nosniff`, referrer policy, permissions policy, frame protection, and no-store cache behavior:
    `curl -I https://<web-origin>/`
14. HTTP response headers on a built asset include CSP and immutable asset cache behavior where supported:
    `curl -I https://<web-origin>/assets/<built-asset>.js`
15. PWA metadata-only browser proof passes on the production web origin: manifest returns HTTP `200`, service worker is active and controlling after reload, offline navigation loads the app shell, cache entries exclude `/v1/` and `/auth/`, and same-origin `/v1/` plus `/auth/` probes are not served by the service worker.
16. CSP `connect-src` contains the production backend and approved IdP origins only; it does not contain wildcard origins, `unsafe-inline`, or `unsafe-eval`.
17. Backup/restore drill evidence exists: source count, restored count, known synthetic case if intentionally seeded, audit rows, backup ID/path, RPO/RTO, and owner signoff. Current prod-rehearsal status: actual isolated Render PITR restore evidence passed using restore target `clinic-case-manager-sync-prod-rehearsal-restore-db`; source/restored counts, sample `stable_id`, and audit rows matched. PHI production still needs owner signoff and final production environment evidence before clinic data is entered.
18. Provider-specific OIDC negative checks pass: wrong issuer, wrong audience, missing role, unknown role, forged browser role/user headers, and missing or incorrect MFA value when MFA claim gating is configured.
19. `SYNTHETIC_OIDC_IDP_ENABLED=false` is confirmed in production-like auth smoke.
20. Deployed smoke runner passes with read-only mode first, then synthetic write mode only if the owner intentionally approves it.
21. No production iPhone sync is enabled by this deployment.

## Manual QA Before Clinic Data

- Complete and sign `docs/web-sync/phi-pilot-go-no-go.md`.
- Confirm separate clean PHI production backend, web/static, and database resources exist.
- Confirm the custom domains were cut over to the clean PHI production services, or distinct PHI production domains were configured and validated.
- Confirm no synthetic rehearsal cases, soft-deleted synthetic smoke rows, or rehearsal audit rows exist in the PHI production database.
- Confirm BAA/vendor posture in writing.
- Confirm auth provider and role mapping using `docs/web-sync/production-oidc-provider-setup.md`.
- Confirm database backups and restore test.
- Confirm migration rollback and failed deploy rollback procedures were rehearsed against an isolated database.
- Confirm logs redact sensitive values.
- Confirm deployed smoke runner output is attached to the release notes without secrets or PHI.
- Confirm owner approves whether patient identifiers can be shown in web.
- If importing from iPhone backup, complete `docs/web-sync/iphone-backup-import.md`, review the dry-run summary, and confirm `IPHONE_BACKUP_IMPORT_ENABLED` is disabled again after the approved import window.
- Run a full synthetic CRUD/conflict/audit walkthrough.
- Keep iPhone app local-first until a later tested sync client PR.
