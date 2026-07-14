# Synthetic Web Sync Staging Deployment Checklist

Updated: 2026-07-12

The current repeatable path is the isolated local/GitHub Actions stack in `docs/web-sync/caseproof-synthetic-staging-runbook.md`. It uses synthetic data only and includes exact-stack API smoke, a direct production-built browser rehearsal, destructive backup/rollback, post-restore smoke, reset, and privacy-safe log review. Feature commit `aaaa621ac72b4c914319bca159299068eeba20a8` and exact-SHA Web Sync CI run `29208999361` prove the original API/rollback sequence. Browser feature commit `91a1126f5519ee9198e2c8c13a7e4fa19564b625` and exact-SHA Web Sync CI run `29210436553` prove the expanded six-job sequence. It is not a production PHI deployment.

The current dormant hosted-admission posture is executable, not inferred from comments: `node scripts/caseproof-hosted-admission-preflight.mjs --expect-dormant` requires an empty reviewed-target registry, empty ingress lists on all three isolated resources, coherent proposed origins, exact OIDC/MFA/audience/claim/profile posture, disabled risky flags, and `autoDeploy: false`. Any future protected hosted action must instead pass `--require-admitted` against the committed reviewed Blueprint with exactly one reviewed target, the same restricted canonical public IPv4 operator CIDRs on database/backend/web, and explicit ingress-rule support confirmation. The preflight is local and side-effect free; it does not deploy, resolve DNS, call Render, create public access, or establish hosted proof.

The Render sections below are retained as historical evidence. The old synthetic staging and production-rehearsal Render resources were deleted on 2026-06-02; their URLs and deployment IDs are not current runtime proof. Do not redeploy or create vendor resources from this checklist without a separate authorized hosted-staging action.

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

This section records the historical synthetic staging shape. Current production custom domains use the separate clean PHI production origins `https://www.cliniccasemanager.app` and `https://api.cliniccasemanager.app`; do not use the synthetic staging URLs below for PHI.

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

For the current local/GitHub Actions CaseProof stack, use the exact-stack rollback command in `docs/web-sync/caseproof-synthetic-staging-runbook.md`. It drops and restores only the named synthetic staging database after verifying project, service, volume, database, and user identity. The generic `docs/web-sync/database-backup-restore-drill.md` remains the separate restore-database procedure for other approved non-production environments.

With the exact stack running, rehearse the production-built web UI before rollback:

```powershell
cd web
npm ci
npx playwright install chromium
npm run smoke:caseproof-synthetic-staging
cd ..
```

The browser runner is restricted to the exact loopback web/backend origins, uses real synthetic OIDC/MFA, covers desktop operator and 390px viewer behavior, and creates no screenshots, traces, videos, reports, or token-bearing artifacts. This is not deployed or hosted browser proof.

For deployed smoke automation, create an untracked local env file such as `..\.env.synthetic-staging-smoke.local` and run:

```powershell
cd sync-backend
npm run smoke:production -- --env-file ..\.env.synthetic-staging-smoke.local
```

Token-mode staging env example:

```text
SMOKE_WEB_URL=https://clinic-case-manager-web-synthetic-staging.onrender.com
SMOKE_BACKEND_URL=https://clinic-case-manager-sync-backend.onrender.com
SMOKE_EXPECTED_AUTH_MODE=token
SMOKE_API_TOKEN=<temporary staging token from Render secret manager>
SMOKE_EXPECTED_ROLE=viewer
SMOKE_SKIP_WRITE_TESTS=true
SMOKE_EXPECT_SYNTHETIC_ONLY=true
SMOKE_ENVIRONMENT_LABEL=synthetic-staging
```

OIDC-mode staging env example:

```text
SMOKE_WEB_URL=https://clinic-case-manager-web-synthetic-staging.onrender.com
SMOKE_BACKEND_URL=https://clinic-case-manager-sync-backend.onrender.com
SMOKE_EXPECTED_AUTH_MODE=oidc
SMOKE_OIDC_ACCESS_TOKEN=<temporary staging OIDC access token>
SMOKE_EXPECTED_ROLE=viewer
SMOKE_SKIP_WRITE_TESTS=true
SMOKE_EXPECT_SYNTHETIC_ONLY=true
SMOKE_ENVIRONMENT_LABEL=synthetic-staging
```

For temporary synthetic write smoke, set `SMOKE_ALLOW_SYNTHETIC_WRITE_TESTS=true`, `SMOKE_SKIP_WRITE_TESTS=false`, and use an isolated operator/admin token or OIDC role. Rotate token-mode credentials or remove temporary elevated OIDC access immediately afterward.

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

Historical OIDC staging blocker before PR #32:

- Owner must provide a synthetic-only staging identity provider or trusted test IdP client with allowed redirect URL `https://clinic-case-manager-web-synthetic-staging.onrender.com/auth/callback`, verified role claims for `viewer`, `operator`, and optionally `admin`, and no PHI access.

## OIDC Synthetic Staging Smoke Update

Date: 2026-05-26

PR #32, `feat: add synthetic OIDC staging provider`, was merged to `main` at commit `8a271d9ffc23a8b15d645e8b66aa721c8e7e0931`. It added a gated synthetic-only OIDC provider under the staging backend at `/synthetic-oidc` so OIDC mode can be tested without a production IdP, production staff accounts, or PHI.

PR #33, `fix: prevent OIDC callback double completion`, was merged to `main` at commit `e8f21fa55587e261e8c0e4e7f55e35d137171da3`. Synthetic staging was redeployed from that commit only; this was not a PHI production deployment.

OIDC staging IdP used:

- Name: Clinic Case Manager Synthetic OIDC IdP.
- Issuer: `https://clinic-case-manager-sync-backend.onrender.com/synthetic-oidc`.
- Client ID: `clinic-case-manager-synthetic-web`.
- Audience: `clinic-case-manager-sync-api`.
- Redirect URI: `https://clinic-case-manager-web-synthetic-staging.onrender.com/auth/callback`.
- MFA claim: not configured for this synthetic smoke. If MFA is configured later, `OIDC_MFA_CLAIM` and `OIDC_REQUIRED_MFA_VALUE` must both be set and must use an exact value match.

Redeploys from commit `e8f21fa55587e261e8c0e4e7f55e35d137171da3`:

- Backend OIDC-mode deploy: `dep-d8aule8g4nts73b90op0`, live on commit `e8f21fa55587e261e8c0e4e7f55e35d137171da3`.
- Web OIDC-mode deploy: `dep-d8aulen7f7vs738qg03g`, live on commit `e8f21fa55587e261e8c0e4e7f55e35d137171da3`.

OIDC-mode staging settings used:

- Backend: `AUTH_MODE=oidc`, `DEV_AUTH_ENABLED=false`, `OIDC_USER_ID_CLAIM=sub`, `OIDC_EMAIL_CLAIM=email`, `OIDC_ROLE_CLAIM=ccm_role`, `CORS_ORIGIN=https://clinic-case-manager-web-synthetic-staging.onrender.com`, `SEED_SYNTHETIC_DATA=false`, and `RUN_MIGRATIONS_ON_START=false`.
- Web: `VITE_AUTH_MODE=oidc`, `VITE_API_BASE_URL=https://clinic-case-manager-sync-backend.onrender.com`, `VITE_OIDC_AUTHORITY=https://clinic-case-manager-sync-backend.onrender.com/synthetic-oidc`, `VITE_OIDC_CLIENT_ID=clinic-case-manager-synthetic-web`, `VITE_OIDC_REDIRECT_URI=https://clinic-case-manager-web-synthetic-staging.onrender.com/auth/callback`, `VITE_OIDC_SCOPE=openid profile email`, and `VITE_OIDC_AUDIENCE=clinic-case-manager-sync-api`.

OIDC smoke results:

- Backend `GET /health`: passed.
- Web HTTP load: passed with HTTP `200`.
- Web OIDC sign-in screen replaced token login: passed.
- Redirect to the synthetic staging IdP: passed.
- Callback success returned to the web dashboard: passed after PR #33.
- `GET /v1/me`: passed for synthetic `viewer`, `operator`, and `admin` roles with `authMode=oidc`.
- Viewer list/open synthetic cases: passed with 3 synthetic seed cases.
- Operator create/edit synthetic case: passed.
- Stale write conflict: passed with HTTP `409` and `sync_conflict`.
- Admin archive synthetic case: passed on an intentionally created synthetic smoke case.
- Audit lookup: passed. Audit events used the verified OIDC actor IDs and roles and did not include synthetic patient identifier values, tokens, auth headers, notes, OCR, attachments, or database URLs.
- Failed callback recovery: passed. An invalid callback showed a recovery screen and the `Return to sign in` button returned to `/`.
- Browser console token review: passed. No tokens were present in console messages observed during the browser smoke. Browser resource errors were limited to a backend favicon `404` and expected post-sign-out `401` requests from stale detail/audit fetches.
- Backend Render log token review: passed for 200 recent backend log entries from `2026-05-26T18:06:52Z` through `2026-05-26T18:51:52Z`; no `Bearer `, `Authorization`, `access_token`, `id_token`, `refresh_token`, or JWT-looking `eyJ` patterns were found.

Negative OIDC checks:

- Browser-supplied `X-User-Role=admin` and `X-User-Id=forged-admin` with a viewer token were ignored; `/v1/me` still returned the verified synthetic viewer actor and role.
- Wrong-audience token check passed. Sending the synthetic ID token to `/v1/me` returned HTTP `401`.
- Invalid role check passed. Requesting synthetic role `super-admin` returned HTTP `400`.
- Wrong-issuer live smoke was not run because the synthetic IdP intentionally does not issue wrong-issuer valid-signed tokens; backend unit tests cover wrong issuer rejection.
- Missing-role live smoke was not run because the synthetic IdP intentionally refuses unsupported roles before issuing tokens; backend unit tests cover missing role rejection.
- MFA live smoke was not run because MFA gating was not configured for this synthetic IdP; backend config and auth tests cover the required exact MFA value behavior.

## Automated Token-Mode Smoke Runner Update

Date: 2026-05-27

PR #42, `ops: add web sync production smoke runner`, was merged to `main` at commit `544e3811b347a27e7f52a1e36c739c740ec41df1`. The deployed smoke runner was then executed from an untracked local `.env.synthetic-staging-smoke.local` file using a freshly rotated Render staging token. The token value was not committed or recorded.

Token-mode staging settings used:

- Backend: `AUTH_MODE=token`, `DEV_AUTH_ENABLED=false`, `SYNTHETIC_OIDC_IDP_ENABLED=false`, `SYNC_API_ROLE=viewer`, `SYNC_API_ACTOR_ID=synthetic-staging-actor`, `SEED_SYNTHETIC_DATA=false`, `RUN_MIGRATIONS_ON_START=false`, and `CORS_ORIGIN=https://clinic-case-manager-web-synthetic-staging.onrender.com`.
- Web: `VITE_AUTH_MODE=token`, `VITE_DEV_AUTH_ENABLED=false`, and `VITE_API_BASE_URL=https://clinic-case-manager-sync-backend.onrender.com`.
- Smoke runner: `SMOKE_EXPECTED_AUTH_MODE=token`, `SMOKE_EXPECTED_ROLE=viewer`, `SMOKE_EXPECT_SYNTHETIC_ONLY=true`, `SMOKE_SKIP_WRITE_TESTS=true`, and `SMOKE_ENVIRONMENT_LABEL=synthetic-staging`.

Redeploys from commit `544e3811b347a27e7f52a1e36c739c740ec41df1`:

- Backend token-mode deploy: `dep-d8bfpbjeo5us73atfuq0`, live after correcting `SYNTHETIC_OIDC_IDP_ENABLED=false`.
- Web token-mode deploy: `dep-d8bfq9km0tmc73dgsv10`, live.
- Earlier backend deploy `dep-d8bfocfavr4c7392t5u0` failed startup because `SYNTHETIC_OIDC_IDP_ENABLED=true` is intentionally rejected when `AUTH_MODE=token`.

Automated smoke runner results:

- Smoke safety checks: passed.
- Backend `GET /health`: passed.
- Web root HTTP load: passed with HTTP `200`.
- Authenticated `GET /v1/me`: passed with `authMode=token` and backend-confirmed `viewer` role.
- Authenticated `GET /v1/cdl-cases`: passed with `3` synthetic cases.
- Invalid token rejection: passed with HTTP `401`.
- Write tests: intentionally skipped for this viewer read-only smoke.
- Backend Render log token review: passed for 100 recent backend log entries from `2026-05-27T14:17:00Z`; no `Bearer `, `Authorization`, `access_token`, `id_token`, `refresh_token`, or JWT-looking `eyJ` patterns were found.

## Automated Token-Mode Write Smoke Update

Date: 2026-05-27

PR #44, `fix: use valid synthetic smoke patient identifier`, was merged to `main` at commit `246337116b880371cc9b62172f0cd476a02c5e2c` after the first hosted write-smoke attempt showed that the runner's `SYNTHETIC, SMOKE` fixture was correctly rejected by backend patient identifier validation. The deployed smoke runner was then rerun from updated `main` with a freshly rotated Render staging token. The token value was not committed or recorded.

Operator write-smoke staging settings used:

- Backend: `AUTH_MODE=token`, `DEV_AUTH_ENABLED=false`, `SYNTHETIC_OIDC_IDP_ENABLED=false`, `SYNC_API_ROLE=operator`, `SYNC_API_ACTOR_ID=synthetic-staging-operator`, `SEED_SYNTHETIC_DATA=false`, `RUN_MIGRATIONS_ON_START=false`, and `CORS_ORIGIN=https://clinic-case-manager-web-synthetic-staging.onrender.com`.
- Smoke runner: `SMOKE_EXPECTED_AUTH_MODE=token`, `SMOKE_EXPECTED_ROLE=operator`, `SMOKE_EXPECT_SYNTHETIC_ONLY=true`, `SMOKE_SKIP_WRITE_TESTS=false`, `SMOKE_ALLOW_SYNTHETIC_WRITE_TESTS=true`, and `SMOKE_ENVIRONMENT_LABEL=synthetic-staging`.

Redeploys from commit `246337116b880371cc9b62172f0cd476a02c5e2c`:

- Operator write-smoke backend deploy: `dep-d8bg30ernols73csie5g`, live.
- Post-smoke viewer backend deploy: `dep-d8bg3qsm0tmc73dh4hh0`, live.

Automated write-smoke results:

- Smoke safety checks: passed.
- Backend `GET /health`: passed.
- Web root HTTP load: passed with HTTP `200`.
- Authenticated `GET /v1/me`: passed with `authMode=token` and backend-confirmed `operator` role.
- Authenticated `GET /v1/cdl-cases`: passed with `4` synthetic cases before the new write-smoke case was created.
- Invalid token rejection: passed with HTTP `401`.
- Synthetic create/update/conflict/audit smoke: passed.
- Stale write conflict: passed with HTTP `409` and `sync_conflict`.
- Audit lookup: passed and did not print or expose the synthetic patient identifier in runner output.
- Archive cleanup: intentionally not performed because the smoke actor was `operator`, not `admin`.
- Post-smoke viewer read-only smoke: passed with `authMode=token`, backend-confirmed `viewer` role, and `5` synthetic cases.
- Old operator token after rotation: passed, returning HTTP `401`.
- Backend Render log token review: passed for 100 recent backend log entries from `2026-05-27T14:37:00Z`; no `Bearer `, `Authorization`, `access_token`, `id_token`, `refresh_token`, JWT-looking `eyJ` patterns, or `SYNTHETIC, S9000` smoke patient identifier values were found.

Final staging state after write smoke:

- `AUTH_MODE=token`.
- `DEV_AUTH_ENABLED=false`.
- `SYNTHETIC_OIDC_IDP_ENABLED=false`.
- `SYNC_API_ROLE=viewer`.
- `SYNC_API_ACTOR_ID=synthetic-staging-actor`.
- The temporary operator token was rotated out.
- No iPhone sync was enabled or connected.

## Automated Admin Archive Cleanup Smoke Update

Date: 2026-05-27

PR #45, `docs: record hosted write smoke results`, was merged to `main` at commit `eadcf9bf85b804fa798ba97db48d05e253d3896d`. The deployed smoke runner was then executed from an untracked local `.env.synthetic-staging-admin-smoke.local` file using a freshly rotated temporary Render staging admin token. The token value was not committed or recorded.

Admin archive-smoke staging settings used:

- Backend: `AUTH_MODE=token`, `DEV_AUTH_ENABLED=false`, `SYNTHETIC_OIDC_IDP_ENABLED=false`, `SYNC_API_ROLE=admin`, `SYNC_API_ACTOR_ID=synthetic-staging-admin`, `SEED_SYNTHETIC_DATA=false`, `RUN_MIGRATIONS_ON_START=false`, and `CORS_ORIGIN=https://clinic-case-manager-web-synthetic-staging.onrender.com`.
- Smoke runner: `SMOKE_EXPECTED_AUTH_MODE=token`, `SMOKE_EXPECTED_ROLE=admin`, `SMOKE_EXPECT_SYNTHETIC_ONLY=true`, `SMOKE_SKIP_WRITE_TESTS=false`, `SMOKE_ALLOW_SYNTHETIC_WRITE_TESTS=true`, and `SMOKE_ENVIRONMENT_LABEL=synthetic-staging`.

Redeploys from commit `eadcf9bf85b804fa798ba97db48d05e253d3896d`:

- Admin archive-smoke backend deploy: `dep-d8bgc0eq1p3s73ea1fm0`, live.
- Post-smoke viewer backend deploy: `dep-d8bgdrj7uimc73aubhgg`, live.

Automated admin archive-smoke results:

- Smoke safety checks: passed.
- Backend `GET /health`: passed.
- Web root HTTP load: passed with HTTP `200`.
- Authenticated `GET /v1/me`: passed with `authMode=token` and backend-confirmed `admin` role.
- Authenticated `GET /v1/cdl-cases`: passed with `5` synthetic cases before the admin smoke case was created.
- Invalid token rejection: passed with HTTP `401`.
- Synthetic create/update/conflict/audit smoke: passed.
- Stale write conflict: passed with HTTP `409` and `sync_conflict`.
- Audit lookup: passed and did not print or expose the synthetic patient identifier in runner output.
- Admin archive cleanup: passed. The admin-created synthetic smoke case was archived/soft-deleted, and the active case count remained `5` after the archive step.
- Post-smoke viewer read-only smoke: passed with `authMode=token`, backend-confirmed `viewer` role, and `5` active synthetic cases.
- Old admin token after rotation: passed, returning HTTP `401`.
- Backend Render log token review: passed for 100 recent backend log entries from `2026-05-27T14:59:00Z`; no `Bearer `, `Authorization`, `access_token`, `id_token`, `refresh_token`, JWT-looking `eyJ` patterns, or `SYNTHETIC, S9000` smoke patient identifier values were found.

Final staging state after admin archive smoke:

- `AUTH_MODE=token`.
- `DEV_AUTH_ENABLED=false`.
- `SYNTHETIC_OIDC_IDP_ENABLED=false`.
- `SYNC_API_ROLE=viewer`.
- `SYNC_API_ACTOR_ID=synthetic-staging-actor`.
- The temporary admin token was rotated out.
- No iPhone sync was enabled or connected.

Remaining blockers before PHI production:

- Replace the synthetic IdP with an owner-approved production IdP or trusted access gateway.
- Confirm BAA/HIPAA posture for hosting, database, logs, backups, auth, and every connected processor.
- Configure real staff MFA, onboarding/offboarding, role mapping, audit retention, and emergency access procedures.
- Complete log redaction review, database backup/restore test, synthetic production smoke, and owner signoff.
- Keep iPhone sync disabled until a separate disabled-by-default iOS sync PR is implemented and tested.

Safety confirmations:

- No PHI production deployment happened.
- No real clinic data was entered.
- No iPhone sync was enabled or connected.
- No iPhone runtime files were changed for this staging update.
