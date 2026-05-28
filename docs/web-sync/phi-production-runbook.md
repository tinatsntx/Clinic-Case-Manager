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
10. Begin the limited web-only PHI pilot.

Do not cut `https://www.cliniccasemanager.app` or `https://api.cliniccasemanager.app` to PHI production until this sequence reaches the final validation steps. If distinct PHI production domains are chosen instead, update Microsoft Entra, backend CORS, web `VITE_API_BASE_URL`, web `VITE_OIDC_REDIRECT_URI`, and CSP `connect-src` before smoke testing.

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
LOG_LEVEL=info
```

Use `RUN_MIGRATIONS_ON_START=true` only during an approved first-deploy migration window, after backup/snapshot confirmation, and return it to `false` immediately afterward.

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
- Smoke runner passes.
- Backup/restore proof exists for `clinic-case-manager-sync-phi-production-db`.
- Backend log review passes with no tokens, credentialed URLs, raw case payloads, or patient identifiers.
- Active database starts clean or has only owner-approved pilot seed state.

## Owner GO

Owner cannot authorize the final gate run or allow PHI entry until:

- Separate clean PHI production resources exist.
- BAA/HIPAA/vendor posture is confirmed.
- PHI production resource gate passes.
- Production env preflight passes.
- Production smoke passes.
- Restore path is approved and evidenced.
- Log review passes.
- Pilot scope is written down.
- Rollback owner is named.
- iPhone sync remains disabled unless a separate iOS sync PR and owner approval exist.

After those items are true, set `PHI_OWNER_GO_NO_GO_CONFIRMED=true` in the untracked gate env file and run `npm run preflight:phi-production`. A `Status: PASS` result is the final no-secret GO record. Do not enter PHI before that pass is recorded.

## Rollback

If any PHI pilot issue appears:

1. Disable or restrict web access.
2. Remove or restrict Microsoft Entra app assignments.
3. Restore from the approved PHI production database backup if needed.
4. Keep the iPhone local-first workflow as fallback.
5. Stop PHI entry until owner review completes.
