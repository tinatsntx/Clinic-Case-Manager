# Synthetic Web Sync Staging Deployment Checklist

This checklist is for a Render staging environment that uses synthetic data only. It is not a production PHI deployment and must not be used with real clinic data.

## Allowed Scope

- Use only synthetic CDL case records, synthetic patient identifiers, and synthetic provider values.
- Use an isolated staging database that will never contain PHI or real clinic data.
- Use staging service names that clearly include `synthetic`, `staging`, or both.
- Keep the iPhone app local-first; do not enable iPhone sync from this staging deployment.

## Prohibited

- Do not enter PHI, real patient data, real doctor data, OCR dumps, notes, reports, photos, backups, screenshots, or production tokens.
- Do not connect this staging stack to the clinic iPhone app.
- Do not treat a successful staging smoke test as production readiness for PHI.
- Do not reuse staging database contents, tokens, or URLs for production.

## Render Staging Environment

Use names that make the environment impossible to confuse with production, for example:

- Database: `clinic-case-manager-sync-staging-db`
- Backend: `clinic-case-manager-sync-backend-staging`
- Web: `clinic-case-manager-web-staging`

Required backend settings:

- `NODE_ENV=production`
- `DEV_AUTH_ENABLED=false`
- `AUTH_MODE=token`
- `DATABASE_URL` from the isolated staging Postgres database
- `CORS_ORIGIN` set to the deployed staging web origin
- `SYNC_API_TOKEN` stored only as a Render secret, at least 24 characters, and rotated after temporary operator/admin smoke testing
- `SYNC_API_ROLE=viewer` for read-only smoke by default
- `SYNC_API_ACTOR_ID=synthetic-staging-actor`
- `RUN_MIGRATIONS_ON_START=true` for first staging deploy, then review before leaving enabled
- `SEED_SYNTHETIC_DATA=false` unless intentionally seeding an isolated demo database
- `LOG_LEVEL=info`

Required web settings:

- `VITE_API_BASE_URL` set to the deployed staging backend origin
- `VITE_DEV_AUTH_ENABLED=false`

If create, edit, archive, or conflict smoke testing is needed, use an isolated synthetic `operator` or `admin` staging token only for that smoke test. Rotate `SYNC_API_TOKEN` immediately afterward and return `SYNC_API_ROLE` to `viewer`.

## Synthetic Smoke Tests

Run these checks with synthetic data only:

1. Backend `GET /health` returns `ok: true`.
2. Web app loads in Chrome from the staging web URL.
3. Login uses the staging token; no token is committed or pasted into docs.
4. Viewer can list synthetic cases or an intentionally created synthetic test case.
5. Operator/admin smoke, if temporarily enabled, can create and edit a synthetic case.
6. A stale update returns HTTP `409` with `sync_conflict`.
7. Audit event appears with actor, role, action, record ID, timestamp, source client, and changed field names only.
8. Browser console and backend logs do not expose PHI, tokens, auth headers, notes, OCR, attachments, database URLs, or raw case values.

## Production PHI Remains Blocked

Do not use this stack with real clinic data until all of the following are complete:

- Owner-approved identity provider or trusted access gateway.
- MFA policy and staff onboarding/offboarding process.
- Server-side role mapping for `viewer`, `operator`, and `admin`.
- Signed BAA/HIPAA-capable posture for hosting, database, logs, backups, auth, and every connected processor.
- Logging review confirming PHI, secrets, tokens, auth headers, OCR, notes, and attachments are redacted or excluded.
- Database backup, restore, retention, and rollback procedures tested.
- Owner signoff that the web app may display the agreed patient identifiers and operational fields.
- Separate, tested iPhone sync PR if the iPhone app is ever connected.

## Staging Deployment Record

Synthetic-only staging was created on Render on 2026-05-26 in `My Workspace` from `main` commit `f3b345fefe50a7c3f8db88d3607f5de6c9b3b1dc`.

Resources:

- Database: `clinic-case-manager-sync-synthetic-staging-db` (`dpg-d8aspp6l51nc73ai113g-a`)
- Backend: `clinic-case-manager-sync-backend-synthetic-staging` (`srv-d8asr7j7uimc73ckr580`)
- Backend URL: `https://clinic-case-manager-sync-backend.onrender.com`
- Web: `clinic-case-manager-web-synthetic-staging` (`srv-d8asr87avr4c73ds81u0`)
- Web URL: `https://clinic-case-manager-web-synthetic-staging.onrender.com`

Notes:

- Render did not allow another free Postgres database in the workspace, so the staging database uses the smallest available isolated Postgres plan, `basic_256mb`.
- Backend was deployed as a native Node service for this staging smoke path. It required `NODE_VERSION=20`, `NPM_CONFIG_PRODUCTION=false`, and build command `npm ci --include=dev && npm run build`.
- Initial smoke used a temporary synthetic `operator` token only to verify create/edit/conflict/audit behavior.
- After smoke, the staging token was rotated, `SYNC_API_ROLE` was returned to `viewer`, `SEED_SYNTHETIC_DATA=false`, and `RUN_MIGRATIONS_ON_START=false`.
- The temporary local smoke token file was removed. The owner must set or rotate a fresh Render `SYNC_API_TOKEN` before further staging access.

Synthetic smoke completed:

- Backend `GET /health`: passed.
- Web HTTP load: passed.
- Authenticated synthetic case list: passed with 3 synthetic seed cases.
- Synthetic edit: passed.
- Stale write conflict: passed with HTTP `409` and `sync_conflict`.
- Audit lookup: passed, and the audit response did not include raw synthetic patient identifiers.
- Post-rotation invalid-token check: passed with HTTP `401`.

## OIDC Merge Staging Update

Date: 2026-05-26

PR #30, `feat: add OIDC auth for web sync`, was merged to `main` at commit `f6b99e9796c6b1e9e1d7800bb893171b72d84682`. Synthetic staging was redeployed from that commit only; this was not a PHI production deployment.

Redeploys from the new `main` commit:

- Backend token-mode deploy: `dep-d8au0tcm0tmc73ef0u8g`, live on commit `f6b99e9796c6b1e9e1d7800bb893171b72d84682`.
- Web token-mode deploy: `dep-d8au0tgg4nts73b86f20`, live on commit `f6b99e9796c6b1e9e1d7800bb893171b72d84682`.
- Temporary operator deploy: `dep-d8au1spkh4rs73flhrmg`, live on commit `f6b99e9796c6b1e9e1d7800bb893171b72d84682`.
- Post-smoke viewer/token-rotation deploy: `dep-d8au2oh9rddc73du1an0`, live on commit `f6b99e9796c6b1e9e1d7800bb893171b72d84682`.

Token-mode smoke results after PR #30:

- Backend `GET /health`: passed.
- Web HTTP load: passed with HTTP `200`.
- `AUTH_MODE=token`, `DEV_AUTH_ENABLED=false`, `VITE_AUTH_MODE=token`, and `VITE_DEV_AUTH_ENABLED=false` were used for smoke.
- `/v1/me`: passed with backend-confirmed `viewer` role and `token` auth mode.
- Authenticated synthetic case list: passed with 3 synthetic cases.
- Temporary `operator` role edit: passed on a synthetic case.
- Stale write conflict: passed with HTTP `409` and `sync_conflict`.
- Audit lookup: passed, using `synthetic-staging-actor` with `operator` role, and the audit payload did not include synthetic patient identifiers.
- Token rotation: passed. The old temporary smoke token returned HTTP `401`, and temporary local token files were removed.
- Staging was returned to `SYNC_API_ROLE=viewer`.

OIDC-mode staging smoke status:

- Not run on Render on 2026-05-26 because no staging IdP/client configuration was present in Render.
- Missing backend configuration included `OIDC_ISSUER`, `OIDC_AUDIENCE`, and `OIDC_JWKS_URL`.
- Missing web configuration included `VITE_OIDC_AUTHORITY`, `VITE_OIDC_CLIENT_ID`, and `VITE_OIDC_REDIRECT_URI`.
- `OIDC_MFA_CLAIM` was not configured. If it is configured later, `OIDC_REQUIRED_MFA_VALUE` must also be configured with the exact required value.

Remaining OIDC staging blocker:

- Owner must provide a synthetic-only staging identity provider or trusted test IdP client with allowed redirect URL `https://clinic-case-manager-web-synthetic-staging.onrender.com/auth/callback`, verified role claims for `viewer`, `operator`, and optionally `admin`, and no PHI access.

Safety confirmations:

- No PHI production deployment happened.
- No real clinic data was entered.
- No iPhone sync was enabled or connected.
- No iPhone runtime files were changed for this staging update.
