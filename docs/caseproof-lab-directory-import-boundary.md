# CaseProof Lab Directory Import Boundary

Generated: 2026-06-19

Status: static guard and documentation hardening. The schema-only SQL migration and restore-drill count coverage now exist, but this boundary still does not add config parsing, `.env.example` entries, production preflight code, PHI gate code, Postgres store implementation, backend routes, route registration, service wiring, web API client methods, UI, auth behavior changes, runtime reads or writes, seed data, production flag enablement, public or no-login links, lab exchange, uploads/storage, AI/model calls, case packet tables, missing-info tables, routing-decision tables, or PHI behavior.

## Why This Boundary Exists

The lab-directory work now has several safe preparatory assets:

- pure row mappers;
- pure DTO mappers;
- pure routing-decision coverage;
- test-only synthetic fixtures.

Those assets are useful only if their import boundaries stay crisp. Fixtures are not production data, and pure DTO/mapper modules are contracts, not runtime behavior. This guard exists to make accidental wiring noisy before a later owner-gated runtime slice changes the boundary intentionally.

## Static Boundary Rules

- Fixtures must stay under `sync-backend/tests/helpers`.
- Fixtures must never be imported by runtime or seed code.
- Fixtures must never be referenced by migration, route, config, preflight, PHI-gate, web runtime, or production script paths.
- Pure lab-directory persistence and DTO mapper modules may export through `sync-backend/src/platform/index.ts` for discoverability, but runtime app/routes/services/db code must not import them yet.
- Platform barrel is for discoverability, not runtime wiring.
- Approved direct account-scope imports in `sync-backend/src/app.ts` and `sync-backend/src/routes/caseProofAccountScopes.ts` remain allowed; this guard does not undo the account-scope endpoint.
- The approved schema-only migration `019_caseproof_lab_directory.sql` and count-only restore-drill references to `caseproof_lab_directory_entries` are allowed; this guard still blocks runtime store, route, web, seed, and write wiring.
- Routing-decision tests may reuse fixtures by mapping synthetic rows through the pure row mapper, but runtime routing must not import the fixtures.
- Negative assertions should report only the offending file path and matched token, not full file contents.

## Current Implementation Boundary

- account-scope endpoint exists;
- lab-directory SQL exists as schema-only `019_caseproof_lab_directory.sql`;
- lab-directory store/API/web display do not exist;
- `CASEPROOF_LAB_DIRECTORY_ENABLED` is not parsed;
- no lab-directory route, route registration, web client method, or Settings UI exists;
- no lab-directory runtime reads/writes, seed data, production flag enablement, lab exchange, or PHI behavior exists.

Future slices must intentionally update this guard when a boundary changes. A later SQL, flag, store, API, web client, or web display implementation must update the expected allowed files and tokens in the same owner-approved slice.

The consolidated implementation handoff in `docs/caseproof-lab-directory-implementation-handoff.md` is the current single-source summary for completed lab-directory assets, absent runtime surfaces, exact approval phrases, and the next allowed implementation order. Read it before reopening any lab-directory slice.

## Guard Test

`sync-backend/tests/caseproofLabDirectoryImportBoundary.test.ts` proves:

- fixture helper tokens stay out of runtime, web runtime, script, and seed paths;
- pure lab-directory mapper/DTO modules stay unwired from app/routes/services/db code;
- the platform barrel stays out of runtime code while approved direct account-scope imports remain allowed;
- lab-directory runtime flag, store, API, and web display surfaces remain absent while the approved SQL file exists;
- this documentation and related lab-directory docs name the boundary.

The guard is static and side-effect-free. It reads repository files only and must not import runtime `app`, route, config, database, or server modules.
