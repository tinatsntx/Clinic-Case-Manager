# Operational Web App Local Dev Guide

This guide runs the Chrome web app, sync backend, and Postgres locally with synthetic data only.

## Docker Compose

```powershell
docker compose -f docker-compose.web-sync.yml up --build
```

Open:

- Web app: `http://localhost:5173`
- Backend health: `http://localhost:8788/health`
- Backend cases: `http://localhost:8788/v1/cdl-cases`
- Postgres: `localhost:5433`

The compose backend runs migrations and seeds synthetic CDL cases on start.

## Local Dev Auth

The compose stack uses `DEV_AUTH_ENABLED=true`.

The web login screen sends explicit dev headers:

- `X-Dev-User`
- `X-Dev-Role`

Roles:

- `viewer`: dashboard, list, detail, audit summary
- `operator`: create and edit
- `admin`: archive/soft delete

Dev auth must stay disabled for production.

## App Commands

Backend:

```powershell
cd sync-backend
npm install
npm test
npm run build
npm run dev
```

Web:

```powershell
cd web
npm install
npm test
npm run build
npm run dev
```

## Synthetic Data

Seed data uses only `SYNTHETIC, S####` patient identifiers and synthetic provider/case values. Do not paste production patient identifiers, OCR text, notes, photos, reports, backups, or screenshots into the local fixtures.

## iPhone Safety

This web/backend stack does not change the iPhone app runtime, SwiftData schema, `ModelContainer`, backup/restore, App Lock, import paperwork, receive case sheet, doctor reports, Google Sheets webhook, or AI proxy behavior. The iPhone app remains local-first and offline-capable.
