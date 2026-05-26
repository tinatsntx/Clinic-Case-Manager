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
- `DATABASE_URL` from the isolated staging Postgres database
- `CORS_ORIGIN` set to the deployed staging web origin
- `SYNC_API_TOKEN` stored only as a Render secret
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

## Current Deployment Blocker

The Render MCP workspace must be selected before Codex can create or inspect Render services from this environment. If the workspace is unavailable, use this checklist and `deploy/render/web-sync-render.yaml` as manual setup references, but create staging resources with the staging names above.
