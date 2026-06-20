# CaseProof Postgres Lab Directory Store Plan

Generated: 2026-06-19

Status: implementation plan and static guard only. This slice does not add SQL migrations, database schema changes, a Postgres store implementation, runtime routes, route registration, service wiring, UI, auth or config behavior changes, runtime reads or writes, seeds, production flag enablement, public or no-login links, lab exchange, uploads or storage, AI/model calls, case packet tables, missing-info tables, routing-decision tables, or PHI behavior.

## Purpose

Slice 37 defined the pure future row contract and mapper for the planned `caseproof_lab_directory_entries` table. Slice 38 added a test-only memory proof that exercises lookup behavior with synthetic fixtures. This plan defines the owner-review checkpoint for a future read-only Postgres lab directory store, but does not implement it.

The future SQL migration remains blocked until Tina provides the exact migration approval phrase in `docs/caseproof-lab-directory-migration-readiness.md`. The future Postgres store implementation remains separately blocked until Tina approves the exact implementation phrase in this document.

The lab-directory dependency order is summarized in `docs/caseproof-lab-directory-implementation-dependency-matrix.md`. The read-only Postgres store comes after schema, restore-drill, and disabled flag scaffolding, and before internal API routes or web display.

## Future Read-Only Store Methods

A future implementation may implement only these read-only methods:

- `getLabDirectoryEntryById(createdByAccountId, entryId)`
- `listLabDirectoryEntriesForAccount(createdByAccountId)`
- `listSelectableLabDirectoryEntriesForAccount(createdByAccountId)`

The implementation must stay read-only only. It must not add create, update, delete, upsert, archive, repair, seed, route integration, UI integration, lab exchange, production enablement, auth behavior, config behavior, or write behavior.

The future store must reuse the pure mappers from `sync-backend/src/platform/labDirectoryPersistenceContract.ts` and the selectable/manual/seamless behavior from `sync-backend/src/platform/labDirectory.ts`. It must not duplicate validation logic.

## Future Query Predicate Contracts

The examples below are predicate contracts and prose only. They are not SQL implementation.

### `getLabDirectoryEntryById(createdByAccountId, entryId)`

Required predicates:

```text
created_by_account_id = first parameter
id = second parameter
deleted_at IS NULL
```

The query must use an explicit column list for only the planned `caseproof_lab_directory_entries` metadata columns. The implementation must not use `SELECT *`.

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

## Future Implementation Tests

A future implementation slice must test:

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
- no route registration;
- no UI integration;
- no PHI or payload fields returned.

## Future Owner Approval Phrase

The future implementation is blocked until Tina provides this exact phrase:

```text
Approved: implement the read-only CaseProof Postgres lab directory store.
```

Approval for this future adapter would not imply approval for routes, UI, runtime service wiring, production flag enablement, SQL migration creation, writes, lab exchange, or PHI behavior.

## Explicit Non-Goals

This planning slice does not implement or approve:

- `019_caseproof_lab_directory.sql`;
- `caseproof_lab_directory_entries`;
- a Postgres lab directory store;
- runtime routes;
- route registration;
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

## Future API Planning Boundary

Slice 40 adds `docs/caseproof-lab-directory-api-plan.md`, `docs/caseproof-lab-directory-api-owner-review.md`, and `sync-backend/tests/caseproofLabDirectoryApiPlanDocs.test.ts` as a docs/static checkpoint for future internal read-only lab-directory API routes. It does not implement routes, route registration, service wiring, web API client methods, config flags, runtime reads, production enablement, or PHI behavior.
