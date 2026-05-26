# Web Sync Planning

This folder is the safety-first planning area for a future Chrome-accessible web app and backend sync path for Clinic Case Manager.

The current iPhone app remains the source of operational continuity until sync is proven safe. The app is local-first today, uses SwiftData on device, and must keep working offline even if any future backend or web app is unavailable.

The first implementation milestone should be read-only web visibility and reporting, not two-way editing. Editing from the web should wait until the data contract, conflict handling, audit trail, rollback plan, and manual QA gates are documented and tested.

## Direction

- Chrome web app: React/Next.js or a similarly documented browser stack.
- Backend API: Node/TypeScript or another clearly documented server stack.
- Database: Postgres or equivalent, with HIPAA/BAA readiness before storing or transmitting PHI outside the device.
- iPhone app: remains local-first with SwiftData as the local/offline cache.
- Sync: versioned API records with stable UUIDs, `createdAt`, `updatedAt`, optional `deletedAt`, `syncVersion`, `lastSyncedAt`, update source metadata, conflict metadata, and an audit trail.

## Non-goals for the First PR

- No web app implementation.
- No backend implementation.
- No live sync endpoints.
- No production database credentials.
- No SwiftData schema changes or migrations.
- No changes to app launch, backup/restore, App Lock, import paperwork, receive case sheet, reports, Google Sheets webhook, AI proxy, or release workflows.

## First Safe Milestone

Build a read-only path first:

1. Define and test DTO/export mapping with synthetic data only.
2. Stand up a local/dev backend skeleton with mock or synthetic CDL case records.
3. Build a Chrome dashboard that reads from that dev backend.
4. Only then consider an iOS sync client, behind a disabled feature flag, starting with export-only or read-only pull.

Google Sheets must not become the authoritative production database for PHI. It can remain an optional export/reporting integration only if privacy, security, BAA/HIPAA, and outbound URL controls are satisfied.
