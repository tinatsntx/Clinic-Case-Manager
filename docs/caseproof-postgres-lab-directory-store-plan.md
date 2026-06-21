# CaseProof Postgres Lab Directory Store Plan

Generated: 2026-06-19
Updated: 2026-06-20

Status: approved read-only implementation complete. The schema-only SQL migration, restore-drill count coverage, disabled flag scaffold, platform-local read-only Postgres lab directory store, and approved disabled-by-default internal API routes now exist. The store implementation itself did not add route behavior, and the later route slice wires the store only through the approved read-only backend lab-directory routes. This plan does not add database schema changes, web API client methods, UI, auth or config behavior changes, runtime writes, seeds, production flag enablement, public or no-login links, lab exchange, uploads or storage, AI/model calls, case packet tables, missing-info tables, routing-decision tables, or PHI behavior.

## Purpose

Slice 37 defined the pure row contract and mapper for the `caseproof_lab_directory_entries` table. Slice 38 added a test-only memory proof that exercises lookup behavior with synthetic fixtures. Slice 56 implements the approved platform-local read-only Postgres lab directory store in `sync-backend/src/platform/caseProofPostgresLabDirectoryStore.ts`.

Slice 57 hardens that store boundary in `docs/caseproof-postgres-lab-directory-store-boundary.md` and `sync-backend/tests/caseproofPostgresLabDirectoryStoreBoundary.test.ts`. The hardening is static and behavior-test only. A later approved route slice wires the store only through `sync-backend/src/app.ts` and `sync-backend/src/routes/caseProofLabDirectory.ts`; the store remains unwired from services, database connection helpers, web code, production enablement, lab exchange, or PHI behavior.

The SQL migration approval phrase has been used for the schema-only migration in `docs/caseproof-lab-directory-migration-readiness.md`. Tina approved the exact Postgres store implementation phrase in Codex on 2026-06-20.

The lab-directory dependency order is summarized in `docs/caseproof-lab-directory-implementation-dependency-matrix.md`. The read-only Postgres store comes after schema, restore-drill, and disabled flag scaffolding. The internal API route phrase, web-display phrase, and synthetic smoke-check phrase have since been used; the test-only smoke proof now moves the next layer to human-review UI proof.

## Implemented Read-Only Store Methods

The implementation exposes only these read-only methods:

- `getLabDirectoryEntryById(createdByAccountId, entryId)`
- `listLabDirectoryEntriesForAccount(createdByAccountId)`
- `listSelectableLabDirectoryEntriesForAccount(createdByAccountId)`

The implementation stays read-only only. It must not add create, update, delete, upsert, archive, repair, seed, route integration, UI integration, lab exchange, production enablement, auth behavior, config behavior, or write behavior.

The store must reuse the pure mappers from `sync-backend/src/platform/labDirectoryPersistenceContract.ts` and the selectable/manual/seamless behavior from `sync-backend/src/platform/labDirectory.ts`. It must not duplicate validation logic.

## Implemented Query Predicate Contracts

The predicates below are implemented by explicit-column read queries in `sync-backend/src/platform/caseProofPostgresLabDirectoryStore.ts`.

### `getLabDirectoryEntryById(createdByAccountId, entryId)`

Required predicates:

```text
created_by_account_id = first parameter
id = second parameter
deleted_at IS NULL
```

The query must use an explicit column list for only the approved `caseproof_lab_directory_entries` metadata columns. The implementation must not use `SELECT *`.

The row must pass through `mapCaseProofLabDirectoryRow`. Missing, deleted, invalid, duplicate, or cross-account rows must return `null`.

### `listLabDirectoryEntriesForAccount(createdByAccountId)`

Required predicates:

```text
created_by_account_id = first parameter
deleted_at IS NULL
```

The query must use an explicit column list. It must map rows through `mapCaseProofLabDirectoryRow` and exclude invalid rows.

### `listSelectableLabDirectoryEntriesForAccount(createdByAccountId)`

The implementation should call or reuse `listLabDirectoryEntriesForAccount(createdByAccountId)`, then apply the existing pure lab-directory selectable/manual/seamless semantics.

It must preserve the Slice 38 behavior that Disconnected unmanaged or in-house manual-only rows may still be selectable when the existing pure contract allows them, while seamless exchange remains limited to active, verified, linked, non-deleted CaseProof lab rows.

## Account Boundary Rules

- `created_by_account_id` is the directory boundary.
- Global lookup by entry ID is forbidden.
- No future method should return another account's entries.
- `display_name` is required display text only and is never identity.
- Display-name collisions across accounts must not merge identity.
- Duplicate IDs must fail closed or be handled deterministically according to the memory proof.
- In-house entries require account ownership compatibility.
- Verified CaseProof labs require linked account identity and active verification.
- Unmanaged labs remain manual-only and are never seamless exchange candidates.
- CaseProof lab exchange, sharing, and cross-account visibility are not implemented by this plan.

## Implementation Tests

The implementation slice tests:

- query requires `created_by_account_id`;
- query excludes deleted rows;
- query excludes invalid rows after mapper validation;
- foreign account rows are not returned;
- duplicate IDs fail closed or are handled deterministically according to the memory proof;
- display-name collision across accounts does not merge identity;
- selectable list preserves manual-only unmanaged labs;
- selectable list preserves manual-only in-house labs when the owning account matches;
- seamless exchange candidate only for active, verified, linked CaseProof lab rows;
- explicit column list only;
- no `SELECT *`;
- no write methods;
- no route registration in the store slice;
- no UI integration;
- no PHI or payload fields returned.
- no app/routes/services/db/web runtime wiring in the store slice.
- static guard failures report only offending file paths and matched tokens.

## Owner Approval Phrase Used

Tina approved this exact phrase before implementation:

```text
Approved: implement the read-only CaseProof Postgres lab directory store.
```

Approval for this adapter did not imply approval for routes, UI, runtime service wiring, production flag enablement, writes, lab exchange, or PHI behavior. The internal API route approval was a separate later gate.

## Explicit Non-Goals

This store implementation does not approve:

- new runtime routes beyond the approved disabled read-only lab-directory routes;
- new route registration beyond the approved lab-directory route registration;
- service wiring;
- UI;
- auth or config behavior changes;
- runtime reads or writes;
- seeds;
- production flag enablement;
- public or no-login links;
- lab exchange;
- uploads or storage;
- AI/model calls;
- case packet tables;
- missing-info tables;
- routing-decision tables;
- PHI behavior.

## API Implementation Boundary

Slice 40 added `docs/caseproof-lab-directory-api-plan.md`, `docs/caseproof-lab-directory-api-owner-review.md`, and `sync-backend/tests/caseproofLabDirectoryApiPlanDocs.test.ts` as a docs/static checkpoint for future internal read-only lab-directory API routes. The exact API route approval phrase was later used, and the backend routes now exist behind `CASEPROOF_LAB_DIRECTORY_ENABLED=false`.

The exact web-display approval phrase was later used, and the read-only Settings web display/client now exists as a minimized, no-argument API client plus unavailable/empty/read-only display states. The synthetic acceptance smoke checks are now implemented as test-only proof in `sync-backend/tests/caseproofLabDirectoryAcceptanceSmoke.test.ts`, preserving the smoke-check approval phrase in `docs/caseproof-lab-directory-acceptance-smoke-plan.md` as an audit anchor rather than a wait gate.
