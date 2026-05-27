# Web Sync Production-Like Non-PHI Rehearsal Runbook

This runbook is the bridge between synthetic staging and any later PHI pilot. It creates or verifies a separate production-like Render stack with non-PHI synthetic data only.

It is not PHI production approval. Do not enter real clinic data, do not connect the iPhone app, and do not enable iPhone sync in this environment.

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
- First deploy migration: one-off Render job `job-d8bjgipo3t8c73cfu8cg` ran `npm run migrate` and succeeded.
- `RUN_MIGRATIONS_ON_START=false` remained the steady-state service setting.

Microsoft Entra rehearsal configuration used:

- Issuer: `https://login.microsoftonline.com/457a7aa8-c607-4038-b524-feb766f50efe/v2.0`
- Audience: `api://bbbe8a8e-e6d9-48ad-ab51-4af8ea006b76`
- JWKS URL: `https://login.microsoftonline.com/457a7aa8-c607-4038-b524-feb766f50efe/discovery/v2.0/keys`
- User ID claim: `sub`
- Email claim: `preferred_username`
- Role claim: `roles`
- Web OIDC authority: `https://login.microsoftonline.com/457a7aa8-c607-4038-b524-feb766f50efe/v2.0`
- Web OIDC scope: `openid profile email api://bbbe8a8e-e6d9-48ad-ab51-4af8ea006b76/ClinicCaseManager.Access`
- MFA claim/value: not configured for this rehearsal because no reliable Entra MFA claim/value was supplied.

Checks completed:

- Backend `/health`: HTTP `200`, `ok: true`.
- Web root: HTTP `200`.
- Web bundle backend-origin check after redeploy: passed. The deployed JS contains `https://clinic-case-manager-sync-backend-prod.onrender.com` and no stale backend origin.
- Production preflight: `PASS` using an untracked local env file.
- Invalid bearer token against `/v1/me`: HTTP `401`.
- Unauthenticated case list: HTTP `401`.
- Backend log review: 100 recent Render log entries reviewed with no hits for `Bearer`, `Authorization`, access/id/refresh token names, JWT-looking values, database URLs, synthetic patient identifiers, patient identifier patterns, or raw case payload field names.

Checks blocked or not run:

- Authenticated OIDC smoke runner: blocked because no temporary Microsoft Entra access token was available in an untracked local smoke env file. Before rerun, acquire a non-PHI rehearsal access token and confirm its `roles` claim includes the expected app role.
- Browser callback retry: the first observed prod-rehearsal callback failed because the deployed JS bundle still referenced the stale backend URL while CSP allowed only the corrected backend origin. The web service was cache-cleared and redeployed from current `main`; users should return to sign in and retry with a fresh Entra authorization code.
- Authenticated role checks: not run for `viewer`, `operator`, or `admin` in prod rehearsal because the Entra token was unavailable.
- Synthetic write/conflict/audit smoke: not run because read-only OIDC smoke has not passed yet.
- Admin archive cleanup smoke: not run because authenticated admin OIDC smoke has not passed yet.
- Database restore drill: the local dry-run script correctly refused the remote Render database because it only permits local/docker-safe synthetic databases. A real non-PHI Render restore drill still needs an isolated restore database or managed snapshot/restore path plus explicit owner approval.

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
- Backend origin: `https://clinic-case-manager-sync-backend-prod.onrender.com`
- Web origin: `https://clinic-case-manager-web-prod-rehearsal.onrender.com`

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
CORS_ORIGIN=https://clinic-case-manager-web-prod-rehearsal.onrender.com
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
VITE_API_BASE_URL=https://clinic-case-manager-sync-backend-prod.onrender.com
VITE_OIDC_AUTHORITY=<chosen IdP authority HTTPS URL>
VITE_OIDC_CLIENT_ID=<chosen SPA client ID>
VITE_OIDC_REDIRECT_URI=https://clinic-case-manager-web-prod-rehearsal.onrender.com/auth/callback
VITE_OIDC_SCOPE=openid profile email
VITE_OIDC_AUDIENCE=<only if the provider requires an audience request parameter>
```

For Microsoft Entra, include the exposed API scope in `VITE_OIDC_SCOPE`, for example `openid profile email api://<application-id-uri>/<scope-name>`, and leave `VITE_OIDC_AUDIENCE` blank unless the chosen provider setup requires it.

## CSP Header Gate

Render static headers are literal. Before deploying `deploy/render/web-sync-prod-rehearsal.yaml`, confirm the web CSP is aligned to the actual prod-rehearsal backend and IdP origins.

The deployed `connect-src` must include only:

- `'self'`
- `https://clinic-case-manager-sync-backend-prod.onrender.com`
- the approved IdP/OIDC authority origin

Do not use wildcard origins, `unsafe-inline`, or `unsafe-eval`.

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
CORS_ORIGIN=https://clinic-case-manager-web-prod-rehearsal.onrender.com
OIDC_ISSUER=<chosen IdP issuer HTTPS URL>
OIDC_AUDIENCE=<chosen API audience>
OIDC_JWKS_URL=<chosen IdP JWKS HTTPS URL>
OIDC_ROLE_CLAIM=ccm_role
RUN_MIGRATIONS_ON_START=false
VITE_AUTH_MODE=oidc
VITE_DEV_AUTH_ENABLED=false
VITE_API_BASE_URL=https://clinic-case-manager-sync-backend-prod.onrender.com
VITE_OIDC_AUTHORITY=<chosen IdP authority HTTPS URL>
VITE_OIDC_CLIENT_ID=<chosen SPA client ID>
VITE_OIDC_REDIRECT_URI=https://clinic-case-manager-web-prod-rehearsal.onrender.com/auth/callback
CSP_CONNECT_SRC=https://clinic-case-manager-sync-backend-prod.onrender.com <chosen IdP authority origin>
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
SMOKE_WEB_URL=https://clinic-case-manager-web-prod-rehearsal.onrender.com
SMOKE_BACKEND_URL=https://clinic-case-manager-sync-backend-prod.onrender.com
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

Remaining PHI production blockers after this rehearsal:

- BAA/HIPAA posture confirmation for hosting, database, logs, backups, auth, and any monitoring.
- Owner-approved staff roster and onboarding/offboarding process.
- Owner-approved first PHI pilot scope.
- Fresh iPhone `.ccmbackup` before any future iPhone connection.
