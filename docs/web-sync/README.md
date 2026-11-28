# Web Sync Overview

This folder is the safety-first operating area for the Clinic Case Manager web app, sync backend, production runbooks, and iPhone sync gates.

The current iPhone app remains local-first and must keep working offline even if the backend or web app is unavailable. Web sync is available through approved backend APIs, but iPhone upload/sync actions remain gated by sign-in, target approval, backend feature flags, and owner signoff.

Clean PHI production resources now exist for the web stack, and the public custom domains are:

- Web: `https://www.cliniccasemanager.app`
- API: `https://api.cliniccasemanager.app`

Do not enter PHI until the owner go/no-go package is signed, BAA/HIPAA/vendor posture is confirmed, the final production preflight and smoke checks pass, and the pilot scope is approved.

## Direction

- Chrome web app: React/Vite under `web/`.
- Backend API: Node/TypeScript/Fastify under `sync-backend/`.
- Database: Postgres or equivalent, with HIPAA/BAA readiness before storing or transmitting PHI outside the device.
- iPhone app: remains local-first with SwiftData as the local/offline cache.
- Sync: versioned API records with stable UUIDs, `createdAt`, `updatedAt`, optional `deletedAt`, `syncVersion`, `lastSyncedAt`, update source metadata, conflict metadata, and an audit trail.

## Still Gated

- Do not use synthetic staging, non-PHI prod rehearsal, or any database containing synthetic smoke rows/audit rows for PHI.
- Do not enable iPhone sync against real clinic data until the production backend is approved for that phone/account and the owner has signed GO.
- Do not commit secrets, tokens, credentialed database URLs, screenshots, OCR dumps, backups, or raw logs.
- Do not change SwiftData schema or `ModelContainer` without a specific reviewed migration plan.

## Current Safe Milestones

- Web/OIDC/custom-domain mechanics are proven.
- Viewer/operator/admin role behavior is proven.
- Browser create/edit/archive is proven.
- CLI and physical iPhone synthetic smoke paths are proven with non-PHI data.
- Backup/restore evidence exists for rehearsal; PHI production restore ownership and final owner signoff still matter before clinic data entry.

Google Sheets must not become the authoritative production database for PHI. It can remain an optional export/reporting integration only if privacy, security, BAA/HIPAA, and outbound URL controls are satisfied.

Stage 2 sync uses `GET /v1/doctor-contacts` for authoritative doctor contacts and keeps `GET /v1/sync/doctor-contacts` for legacy envelope readers. The [clinic settings contract](clinic-settings-sync-contract.md) and [device-record contract](device-owned-records-sync-contracts.md) incorporate the 2026-11-28 D6 addendum and the integration owner's round-2 decisions on contact fields, paging, admin writes and turnaround keys.

Use `../vision-goal-loop-status.md` as the live web/iOS/phone-browser parity scoreboard, including the mobile smoke checklist and the next smallest safe slice. For executive reporting parity, use `../executive-reporting-parity-map.md` before adding a web executive report route, export surface, delivery workflow, or backend report history. For in-house lab row-level parity, start with `../in-house-lab-workflow-contract.md`, `../in-house-lab-row-sync-contract.md`, and `../in-house-lab-runtime-plan.md` before adding storage, import, sync, or editing.
