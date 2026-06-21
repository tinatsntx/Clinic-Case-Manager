# CaseProof Lab Directory Persistence Contract

Generated: 2026-06-19

Status: pure row contract, mapper helpers, and tests, now reused by the approved read-only lab-directory store and disabled backend routes. The schema-only SQL migration, disabled runtime flag, read-only Postgres store, and disabled internal backend routes exist in separately approved slices, but this contract does not add web API client methods, UI, account switching, runtime writes, seed data, production flag enablement, public or no-login links, lab exchange, upload or storage behavior, AI/model calls, case packet tables, missing-info tables, routing-decision tables, or PHI behavior.

## Purpose

This contract prepared the `caseproof_lab_directory_entries` row shape before the schema slice existed. It gave the schema and later store work a tested mapper target while preserving the gate ladder: the schema, disabled flag, read-only store, disabled backend routes, and read-only Settings web display were approved separately. Tina's standing approval now moves synthetic smoke checks forward, while production enablement, writes, lab exchange, public/no-login links, uploads/storage, AI/model calls, and PHI behavior still require separate tracked slices with passing gates.

The implementation lives in:

```text
sync-backend/src/platform/labDirectoryPersistenceContract.ts
```

The focused tests live in:

```text
sync-backend/tests/platformLabDirectoryPersistenceContract.test.ts
```

## Future Row Shape

The pure row schema is `caseProofLabDirectoryPersistenceRowSchema`. It mirrors the approved table columns for `caseproof_lab_directory_entries`:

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

Slice 50 adds import-boundary hardening in `docs/caseproof-lab-directory-import-boundary.md` and `sync-backend/tests/caseproofLabDirectoryImportBoundary.test.ts`. Persistence mapper tests may use shared fixtures, but the mapper contract remains pure; no fixture import into the approved SQL migration, Postgres lab-directory store, runtime route, service wiring, seed data, or web UI is allowed.

Slice 39 adds `docs/caseproof-postgres-lab-directory-store-plan.md` and `docs/caseproof-postgres-lab-directory-store-owner-review.md` as the read-only Postgres implementation checkpoint. That checkpoint was docs/static tests only; a later approved slice implemented the read-only store while this mapper contract remained pure.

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

## Still Blocked Outside The Approved Backend Read Path

This mapper contract does not approve or create:

- web API client or display
- account switching
- runtime writes
- route expansion beyond the approved disabled read-only list/detail endpoints
- UI implementation
- account-scoped authorization changes
- production enablement
- public or no-login links
- lab exchange
- uploads or storage
- AI/model calls
- PHI behavior

The schema, disabled flag, read-only store, disabled backend route, and read-only web display approvals were recorded separately. Tina's standing approval now moves synthetic smoke checks forward, with this phrase preserved as an audit anchor:

```text
Approved: implement the synthetic CaseProof lab directory acceptance smoke checks.
```
