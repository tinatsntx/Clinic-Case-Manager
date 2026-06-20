# CaseProof Lab Directory Persistence Contract

Generated: 2026-06-19

Status: pure future row contract, mapper helpers, and tests only. No SQL migration, database schema change, Postgres store implementation, runtime route, route registration, service wiring, UI, auth or config behavior change, runtime read or write, seed data, production flag enablement, public or no-login link, lab exchange, upload or storage behavior, AI/model call, case packet table, missing-info table, routing-decision table, or PHI behavior is implemented.

## Purpose

This contract prepares the future `caseproof_lab_directory_entries` row shape before any schema slice exists. It gives later SQL and store work a tested mapper target while preserving the current gate: `019_caseproof_lab_directory.sql` must not be created until Tina provides the exact approval phrase documented in the lab-directory migration readiness package.

The implementation lives in:

```text
sync-backend/src/platform/labDirectoryPersistenceContract.ts
```

The focused tests live in:

```text
sync-backend/tests/platformLabDirectoryPersistenceContract.test.ts
```

## Future Row Shape

The pure row schema is `caseProofLabDirectoryPersistenceRowSchema`. It mirrors the future table columns planned for `caseproof_lab_directory_entries`:

```text
id
created_by_account_id
entry_kind
display_name
connection_status
caseproof_verification_status
owning_account_id
linked_caseproof_account_id
synthetic
created_at
updated_at
deleted_at
```

The TypeScript row alias is `CaseProofLabDirectoryPersistenceRow`. The name intentionally avoids colliding with the broader historical `CaseProofLabDirectoryRow` type exported by `accountPersistenceContract.ts`.

## Pure Mappers

The module exports only pure helpers:

- `mapCaseProofLabDirectoryRow`
- `mapLabDirectoryRowToEntry`
- `isDeletedLabDirectoryRow`
- `isActiveLabDirectoryRow`
- `assertLabDirectoryRowTrustedIdentityRules`

`mapLabDirectoryRowToEntry` converts the future snake-case row into the existing pure `LabDirectoryEntry` contract. It reuses the existing lab-directory validation and selection helpers instead of duplicating routing rules.

`mapCaseProofLabDirectoryRow` adds row metadata:

- `rowId`
- `createdAt`
- `updatedAt`
- `deletedAt`
- `deleted`
- `active`
- `manualSelectable`
- `seamlessExchangeCandidate`

Soft-deleted rows can still be mapped for review, but they are never active, manually selectable, or seamless exchange candidates.

## Test-Only Memory Proof

Slice 38 adds a synthetic memory proof in:

```text
sync-backend/tests/helpers/memoryCaseProofLabDirectoryStore.ts
```

with tests in:

```text
sync-backend/tests/platformLabDirectoryMemory.test.ts
```

and docs in:

```text
docs/caseproof-lab-directory-memory-proof.md
```

The memory proof uses these pure mappers with constructor-provided synthetic fixtures only. It is not exported from `sync-backend/src/platform/index.ts`, is not imported by runtime code, and does not add SQL, Postgres store implementation, routes, runtime reads or writes, UI, production enablement, or PHI behavior.

Slice 46 adds shared synthetic row builders in `sync-backend/tests/helpers/caseproofLabDirectoryFixtures.ts`, with tests in `sync-backend/tests/caseproofLabDirectoryFixtures.test.ts` and docs in `docs/caseproof-lab-directory-synthetic-fixtures.md`. The builders output frozen `CaseProofLabDirectoryPersistenceRow` objects for tests only and are not production seed data.

Slice 47 adopts those shared builders in `sync-backend/tests/platformLabDirectoryPersistenceContract.test.ts` for existing pure mapper coverage instead of local ad hoc row fixtures. The mapper contract remains pure and does not add SQL, runtime store wiring, routes, UI, seed data, production enablement, or PHI behavior.

Slice 50 adds import-boundary hardening in `docs/caseproof-lab-directory-import-boundary.md` and `sync-backend/tests/caseproofLabDirectoryImportBoundary.test.ts`. Persistence mapper tests may use shared fixtures, but the mapper contract remains pure and unwired; no SQL migration, Postgres lab-directory store, runtime route, service wiring, seed data, or web UI is added.

Slice 39 adds `docs/caseproof-postgres-lab-directory-store-plan.md` and `docs/caseproof-postgres-lab-directory-store-owner-review.md` as the future read-only Postgres implementation checkpoint. That checkpoint is docs/static tests only; it does not implement a Postgres store.

## Identity Invariants

The persistence row contract fails closed for invalid identity combinations:

- `display_name` is required but never trusted identity.
- `created_by_account_id` is required.
- `synthetic` must be explicit.
- `caseproof_lab` rows require `linked_caseproof_account_id`.
- `caseproof_lab` rows cannot use `caseproof_verification_status = not_applicable`.
- Non-CaseProof entries cannot use `verified`, `pending`, or `revoked` verification status.
- Non-CaseProof entries cannot link a CaseProof account.
- `in_house_lab` rows require `owning_account_id`.
- External `caseproof_lab` and `unmanaged_lab` rows must not use `owning_account_id`.
- Deleted rows are not active.
- Blocked, inactive, pending-invite, and not-connected rows are not seamless exchange candidates.

`assertLabDirectoryRowTrustedIdentityRules` reports display names as untrusted identity, marks unmanaged labs as manual-only, marks in-house labs as internal-only, and exposes a verified CaseProof account id only for active, verified, linked, non-deleted CaseProof lab rows.

## Still Blocked

This slice does not approve or create:

- `019_caseproof_lab_directory.sql`
- `caseproof_lab_directory_entries`
- a Postgres lab-directory store
- runtime reads or writes
- route or service wiring
- UI
- account-scoped authorization changes
- production enablement
- PHI behavior

The future SQL slice remains blocked until Tina provides:

```text
Approved: create the schema-only CaseProof migration 019_caseproof_lab_directory.sql for tables caseproof_lab_directory_entries, with no runtime routes, writes, UI, production enablement, or PHI behavior.
```
