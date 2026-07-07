# CaseProof Lab Directory Import Boundary

Generated: 2026-06-19
Updated: 2026-06-20

Status: static guard and documentation hardening. The schema-only SQL migration, restore-drill count coverage, disabled `CASEPROOF_LAB_DIRECTORY_ENABLED=false` config/preflight/PHI-gate scaffold, read-only Postgres store, internal read-only backend API routes, and approved Settings web display/client now exist. The Dashboard may expose only the compact `Open CaseProof module` shortcut and no lab-directory detail, and this boundary still does not add additional web API client methods, additional UI actions, auth behavior changes, runtime writes, seed data, production flag enablement, public or no-login links, lab exchange, uploads/storage, AI/model calls, case packet tables, missing-info tables, routing-decision tables, or PHI behavior.

## Why This Boundary Exists

The lab-directory work now has several safe preparatory assets:

- pure row mappers;
- pure DTO mappers;
- pure API policy contract;
- pure routing-decision coverage;
- test-only synthetic fixtures.

Those assets are useful only if their import boundaries stay crisp. Fixtures are not production data, and pure DTO/mapper modules are contracts that are now consumed only by the approved internal read-only route. This guard exists to make accidental wiring noisy before a later owner-gated runtime slice changes the boundary intentionally.

## Static Boundary Rules

- Fixtures must stay under `sync-backend/tests/helpers`.
- Fixtures must never be imported by runtime or seed code.
- Fixtures must never be referenced by migration, production route, config, preflight, PHI-gate, web runtime, or production script paths.
- Pure lab-directory persistence, DTO mapper, and API policy modules may export through `sync-backend/src/platform/index.ts` for discoverability. Runtime imports are limited to the approved internal read-only backend route; services, db code, web code, writes, seeds, and production enablement must not import them.
- Lab-directory API route work updated this guard with explicit allowed route-policy wiring in the same owner-approved commit; `labDirectoryApiPolicy` remains route-only and must stay out of services, web client code, and UI.
- Platform barrel is for discoverability, not runtime wiring.
- Approved direct account-scope imports in `sync-backend/src/app.ts` and `sync-backend/src/routes/caseProofAccountScopes.ts` remain allowed; this guard does not undo the account-scope endpoint.
- The approved schema-only migration `019_caseproof_lab_directory.sql` and count-only restore-drill references to `caseproof_lab_directory_entries` are allowed; this guard still blocks runtime store, route, web, seed, and write wiring.
- The approved disabled flag scaffold may appear only in `sync-backend/src/config.ts`, `sync-backend/.env.example`, `scripts/web-sync-production-preflight.mjs`, and `scripts/web-sync-phi-production-gate.mjs`; this guard still blocks route, web, seed, and write wiring.
- The approved read-only Postgres lab-directory store may appear in `sync-backend/src/platform/caseProofPostgresLabDirectoryStore.ts`, `sync-backend/src/app.ts`, and `sync-backend/src/routes/caseProofLabDirectory.ts` only; it must stay read-only, disabled-route-wired, and unwired from other routes, services, web code, seeds, production enablement, writes, lab exchange, public/no-login links, and PHI behavior.
- Routing-decision tests may reuse fixtures by mapping synthetic rows through the pure row mapper, but runtime routing must not import the fixtures.
- Negative assertions should report only the offending file path and matched token, not full file contents.

## Current Implementation Boundary

- account-scope endpoint exists;
- lab-directory SQL exists as schema-only `019_caseproof_lab_directory.sql`;
- lab-directory flag exists as disabled config-only `CASEPROOF_LAB_DIRECTORY_ENABLED=false`;
- lab-directory store exists as a platform-local read-only adapter;
- lab-directory API routes exist and the approved Settings web display/client is limited to explicit files;
- no lab-directory write route, public/no-login route, lab-exchange route, production-enabled route, or PHI behavior exists;
- no lab-directory runtime reads/writes, seed data, production flag enablement, lab exchange, or PHI behavior exists.

Future slices must intentionally update this guard when a boundary changes. A later API, web client, or web display implementation must update the expected allowed files and tokens in the same owner-approved slice.

The schema boundary hardening in `docs/caseproof-lab-directory-schema-boundary-hardening.md` records the post-migration proof that the new table remains schema-only, metadata-only, and non-PHI. The Postgres store boundary hardening in `docs/caseproof-postgres-lab-directory-store-boundary.md` records the proof that the approved read-only store remains explicit-column, account-bound, write-free, wired only through the approved disabled backend route and Settings-only web display path, production-disabled, and PHI-free. The consolidated implementation handoff in `docs/caseproof-lab-directory-implementation-handoff.md` is the current single-source summary for completed lab-directory assets, remaining blocked runtime surfaces, exact approval phrases, and the next allowed implementation order. Read these before reopening any lab-directory slice.

## Guard Test

`sync-backend/tests/caseproofLabDirectoryImportBoundary.test.ts` proves:

- fixture helper tokens stay out of runtime, web runtime, script, and seed paths;
- pure lab-directory mapper/DTO/policy modules stay wired only through the approved internal route and remain out of services/db/web code;
- the platform barrel stays out of runtime code while approved direct account-scope imports remain allowed;
- the approved disabled lab-directory runtime flag remains limited to config/env/gates plus the approved backend route and approved Settings-only display/client;
- this documentation and related lab-directory docs name the boundary.

`sync-backend/tests/caseproofLabDirectorySchemaBoundary.test.ts` separately pins the approved SQL file to schema-only statements, metadata-only columns, allowed table/account references, and table-route-inactive usage.

`sync-backend/tests/caseproofPostgresLabDirectoryStoreBoundary.test.ts` separately pins the approved store to read-only source, explicit columns, `created_by_account_id` predicates, wiring only through the approved disabled backend route and approved Settings display/client path, and disabled flag behavior.

The guard is static and side-effect-free. It reads repository files only and must not import runtime `app`, route, config, database, or server modules.
