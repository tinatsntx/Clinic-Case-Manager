# Clinic Case Manager Sync Backend

Node/TypeScript backend for the operational Chrome web app. It serves synthetic/dev CDL case workflows locally and is designed for a Postgres-compatible production database once HIPAA/BAA, auth, and deployment inputs are supplied.

## Local Commands

```powershell
npm install
npm run build
npm test
npm run dev
```

With Postgres running:

```powershell
Copy-Item .env.example .env
npm run migrate
npm run seed
npm run dev
```

Local backend URL: `http://localhost:8788`

## API

- `GET /health`
- `GET /v1/cdl-cases`
- `GET /v1/cdl-cases/:id`
- `POST /v1/cdl-cases`
- `PUT /v1/cdl-cases/:id`
- `DELETE /v1/cdl-cases/:id` soft deletes only
- `GET /v1/sync/cdl-cases?since=...`
- `POST /v1/sync/cdl-cases/batch`
- `GET /v1/audit/cdl-cases/:id`

## Auth

Local development can enable explicit dev headers with `DEV_AUTH_ENABLED=true`:

- `X-Dev-User: synthetic-operator`
- `X-Dev-Role: viewer | operator | admin`

Production refuses to start when dev auth is enabled. The backend supports two auth modes:

- `AUTH_MODE=token` for local development, synthetic staging, and narrow service use. Token mode ignores client-supplied `X-User-Role` and `X-User-Id`; it uses server-side `SYNC_API_ROLE` and `SYNC_API_ACTOR_ID`.
- `AUTH_MODE=oidc` for production staff auth. OIDC mode validates issuer, audience, expiration, and signature through JWKS, maps verified role claims to `viewer`, `operator`, or `admin`, and exposes the verified actor through `GET /v1/me`.

Production PHI use still requires an owner-approved identity provider, MFA policy, role mapping, and BAA/HIPAA posture confirmation.

For synthetic Render OIDC staging only, the backend can expose a small test IdP when `SYNTHETIC_OIDC_IDP_ENABLED=true`. This provider issues synthetic `viewer`, `operator`, and `admin` roles for smoke testing the web OIDC redirect, callback, JWKS, and backend role path. Keep it disabled for PHI production and do not use real staff accounts or clinic data with it.

## Safety Notes

- Seed data is synthetic only.
- Audit events store actor, role, record ID, action, timestamp, source client, and changed field names only.
- Notes, raw OCR fields, and attachment payloads are not accepted in the v1 CDL case record schema.
