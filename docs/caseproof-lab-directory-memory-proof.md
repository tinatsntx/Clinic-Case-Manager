# CaseProof Lab Directory Memory Proof

Generated: 2026-06-19

Status: test-only proof. `sync-backend/tests/helpers/memoryCaseProofLabDirectoryStore.ts` is a synthetic in-memory read store for Vitest coverage only. It is not exported from the production platform barrel, is not imported by runtime code, and does not add SQL migrations, database schema changes, Postgres store implementation, runtime routes, route registration, service wiring, UI, auth or config behavior changes, runtime reads or writes, seeds, production flag enablement, public or no-login links, lab exchange, uploads or storage, AI/model calls, case packet tables, missing-info tables, routing-decision tables, or PHI behavior.

## Why This Exists

Slice 37 defined the pure future row contract and mapper for the planned `caseproof_lab_directory_entries` table. The memory proof exercises future lookup behavior using synthetic fixture rows before any SQL table exists yet and before any Postgres store exists yet. In this slice, no SQL table exists yet and no Postgres store exists yet.

Slice 46 adds shared synthetic fixture builders in `sync-backend/tests/helpers/caseproofLabDirectoryFixtures.ts`, with documentation in `docs/caseproof-lab-directory-synthetic-fixtures.md`. Future memory-store and smoke tests should reuse those builders where safe instead of inventing ad hoc lab-directory rows. The builders are test-only and are not database seed data or production data.

Slice 47 adopts those shared builders in `sync-backend/tests/platformLabDirectoryMemory.test.ts` for the existing memory-store proof rows and account IDs. The proof remains test-helper-only, synthetic-only, and runtime-unwired.

The proof answers these questions:

- Can an active unmanaged lab row be read as a manual-only selectable lab?
- Can an active, verified, linked CaseProof lab row be read as a seamless exchange candidate by contract?
- Can an in-house lab stay internal to its owning and created account?
- Can deleted, invalid, duplicate, blocked, inactive, pending, and not-connected rows follow the existing fail-closed or manual-only contract?
- Can display name collisions across accounts avoid identity merging?
- Can returned records stay defensive copies without raw snake-case row fields or PHI/payload fields?

## Test-Only Boundary

The helper lives under:

```text
sync-backend/tests/helpers/memoryCaseProofLabDirectoryStore.ts
```

The tests live under:

```text
sync-backend/tests/platformLabDirectoryMemory.test.ts
```

The helper accepts only constructor-provided synthetic row fixtures. It performs no database I/O, network calls, file writes, auth checks, route registration, model calls, uploads, storage access, seeds, or external lab behavior.

It uses the existing pure helpers from:

```text
sync-backend/src/platform/labDirectoryPersistenceContract.ts
sync-backend/src/platform/labDirectory.ts
```

It does not duplicate validation rules. Invalid rows are ignored for lookup purposes so fixture mistakes fail closed instead of becoming runtime behavior.

## Lookup Semantics Proven

The memory proof exposes:

- `getLabDirectoryEntryById(createdByAccountId, entryId)`
- `listLabDirectoryEntriesForAccount(createdByAccountId)`
- `listSelectableLabDirectoryEntriesForAccount(createdByAccountId)`

`getLabDirectoryEntryById` returns one mapped, non-deleted row by created-by account and ID. It returns `null` for unknown, deleted, invalid, duplicate, or cross-account IDs.

`listLabDirectoryEntriesForAccount` returns non-deleted, valid, non-duplicate entries created by that account, including non-selectable entries that future display code may need to explain.

`listSelectableLabDirectoryEntriesForAccount` returns only entries that are selectable by the existing pure lab-directory contract and the current account boundary. In-house rows are selectable only when `owningAccountId` matches the created-by account being listed. Disconnected unmanaged or in-house rows may still be manual-only selectable when the existing contract allows them; they are never seamless exchange candidates.

Empty stores return `null` or `[]` safely.

## Account Boundaries

The proof uses one synthetic clinic account and one synthetic lab account. Clinic-created unmanaged rows return only for the clinic account. Lab-created CaseProof rows return only for the lab-created account unless future sharing is explicitly modeled in a separate owner-approved slice.

Display name is not identity. The phrase display name is not identity is a hard memory-proof invariant. Two accounts may use the same display name without merging identities, and duplicate row IDs fail closed instead of choosing a winner.

## Lab Types

The memory proof keeps unmanaged, CaseProof, and in-house lab rows separate.

Unmanaged labs are manual-only. They can be selectable for packet preparation, but they are never seamless exchange candidates and never link a CaseProof account.

CaseProof labs require linked CaseProof account identity. Only active, verified, linked, non-deleted CaseProof lab rows can become seamless exchange candidates by contract.

In-house labs require owning account identity. They remain internal-only and are not external CaseProof exchange targets.

## Still Not Implemented

This proof does not implement:

- `019_caseproof_lab_directory.sql`
- `caseproof_lab_directory_entries`
- SQL queries or migrations
- Postgres store methods
- runtime store wiring
- route registration
- service wiring
- UI
- auth or OIDC account mapping
- seed data
- production flag enablement
- public or no-login links
- external lab sending
- uploads or storage
- AI/model calls
- case packet tables
- missing-info tables
- routing-decision tables
- production PHI behavior

## Next Gates

Before SQL can be created, Tina must provide the exact future approval phrase documented in `docs/caseproof-lab-directory-migration-readiness.md`.

Slice 39 adds `docs/caseproof-postgres-lab-directory-store-plan.md`, `docs/caseproof-postgres-lab-directory-store-owner-review.md`, and `sync-backend/tests/caseproofPostgresLabDirectoryStorePlanDocs.test.ts` as a docs/static owner-review package for a future read-only Postgres lab directory store. It does not implement that store.

Slice 40 adds `docs/caseproof-lab-directory-api-plan.md`, `docs/caseproof-lab-directory-api-owner-review.md`, and `sync-backend/tests/caseproofLabDirectoryApiPlanDocs.test.ts` as a docs/static owner-review package for future internal read-only lab-directory API routes. It does not implement routes or web API client methods.

Before a real Postgres lab-directory implementation, a later owner-approved slice should document and test:

- exact read-only method names;
- explicit SQL column lists;
- no `SELECT *`;
- soft-delete and connection-status predicates;
- deterministic duplicate handling until database uniqueness exists;
- created-by account boundary checks;
- in-house owning-account boundary checks;
- display-name collision behavior;
- no raw-row echoes;
- no PHI, credentials, tokens, OCR, file, image, note, payload, or free-text fields;
- no routes, UI, writes, production flag enablement, or PHI behavior.
