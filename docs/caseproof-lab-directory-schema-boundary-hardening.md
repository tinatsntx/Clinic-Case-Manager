# CaseProof Lab Directory Schema Boundary Hardening

Generated: 2026-06-20

Status: static guard and documentation hardening after the approved schema-only migration, disabled flag scaffold, read-only Postgres store, and disabled-by-default internal API routes. This document does not add new backend routes, route registration beyond the approved lab-directory route, service wiring, web API client methods, UI, auth behavior changes, runtime writes, seed data, production flag enablement, public or no-login links, lab exchange, uploads or storage, AI/model calls, case packet tables, missing-info tables, routing-decision tables, attachment tables, public-link tables, or PHI behavior.

## Purpose

The approved migration `019_caseproof_lab_directory.sql` created table `caseproof_lab_directory_entries` and metadata indexes only. This hardening records the post-migration boundary so future slices can intentionally expand one layer at a time instead of accidentally turning the table into runtime behavior.

The required proof terms for this checkpoint are:

- schema-only;
- metadata-only;
- table-route-inactive;
- non-PHI.

## Boundary Rules

- Schema-only means the migration may contain `CREATE TABLE IF NOT EXISTS caseproof_lab_directory_entries` and metadata indexes on that same table.
- Schema-only excludes DML, triggers, functions, policies, views, grants, role/database/schema changes, comments, row-level-security changes, seed data, and default value generation.
- Metadata-only means the table keeps the bounded column set for lab-directory identity and status metadata.
- Metadata-only excludes patient, case, OCR, raw payload, credential, public-link, AI, attachment, routing, draft, blob, and freeform JSON columns.
- Table-route-inactive means the table name may appear in the migration, the count-only restore drill, and the approved platform-local read-only Postgres store, but not in route, service, config, preflight, PHI-gate, seed, web client, or UI code.
- The disabled `CASEPROOF_LAB_DIRECTORY_ENABLED=false` scaffold may appear in config, `.env.example`, production preflight, the PHI gate, `sync-backend/src/app.ts`, and the approved read-only lab-directory route. It must not be consumed by services, unrelated routes, stores, web client code, or UI.
- Non-PHI means the table stores no patient identifiers, clinical notes, raw OCR, image bytes, attachments, URLs, tokens, or case-packet content.
- No additional runtime route, web client, UI, write path, seed path, production flag enablement, or PHI behavior is approved by this hardening.

## Allowed References

The only approved non-doc, non-test references to `caseproof_lab_directory_entries` at this checkpoint are:

- `sync-backend/src/db/migrations/019_caseproof_lab_directory.sql`;
- `scripts/web-sync-db-restore-drill.mjs`, count-only for backup/restore drill proof.
- `sync-backend/src/platform/caseProofPostgresLabDirectoryStore.ts`, read-only explicit-column store queries only.

The migration may reference `caseproof_accounts` as the account table for `created_by_account_id`, `owning_account_id`, and `linked_caseproof_account_id`. It must not target packet, missing-info, routing, attachment, AI, public-link, send, upload, or case tables.

## Current Runtime Boundary

At this checkpoint, the approved disabled-by-default internal backend routes exist:

```http
GET /v1/caseproof/lab-directory
GET /v1/caseproof/lab-directory/:entryId
```

These remain absent:
- lab-directory web API client methods beyond the approved no-argument read-only client;
- Settings lab-directory UI beyond the approved read-only display;
- lab exchange behavior;
- runtime writes;
- seed data;
- production flag enablement;
- PHI behavior.

The Postgres store approval phrase has been used:

```text
Approved: implement the read-only CaseProof Postgres lab directory store.
```

The internal API route approval phrase has also been used for the disabled-by-default backend routes:

```text
Approved: implement the read-only internal CaseProof lab directory API routes.
```

The web-display approval phrase recorded in `docs/caseproof-lab-directory-implementation-handoff.md` has been used for the approved read-only Settings display/client. The next owner-gated implementation remains blocked until Tina gives the exact synthetic smoke-check phrase recorded in `docs/caseproof-lab-directory-acceptance-smoke-plan.md`.

## Guard Test

`sync-backend/tests/caseproofLabDirectorySchemaBoundary.test.ts` proves:

- the migration has one table statement and metadata index statements only;
- the migration targets only `caseproof_lab_directory_entries` and references only `caseproof_accounts`;
- the column list remains metadata-only and excludes PHI, payload, route, flag, and lab-exchange fields;
- table references remain inactive outside the migration, count-only restore-drill reference, and approved platform-local store; route and app references remain limited to the approved disabled backend route boundary;
- this document is linked from the consolidated handoff, import-boundary doc, and dependency matrix.

The guard is static and side-effect-free. It reads repository files only and must not import runtime `app`, route, config, database, or server modules.
