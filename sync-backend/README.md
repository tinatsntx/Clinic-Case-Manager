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

Production refuses to start when dev auth is enabled. Production requires `SYNC_API_TOKEN`, a specific `CORS_ORIGIN`, and `DATABASE_URL`. In production token mode, the backend ignores client-supplied `X-User-Role` and `X-User-Id`; it uses server-side `SYNC_API_ROLE` and `SYNC_API_ACTOR_ID` instead. `SYNC_API_ROLE` defaults to `viewer`, so write access must be intentionally granted through deployment configuration.

Real staff identity and per-user role mapping should be added in a later PR through a trusted auth gateway or identity provider that strips external identity headers and injects verified claims.

## Safety Notes

- Seed data is synthetic only.
- Audit events store actor, role, record ID, action, timestamp, source client, and changed field names only.
- Notes, raw OCR fields, and attachment payloads are not accepted in the v1 CDL case record schema.
