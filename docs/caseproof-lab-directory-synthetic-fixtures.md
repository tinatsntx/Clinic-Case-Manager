# CaseProof Lab Directory Synthetic Fixtures

Generated: 2026-06-19

Status: test-only fixture contract and static guard. `sync-backend/tests/helpers/caseproofLabDirectoryFixtures.ts` provides synthetic row builders for Vitest coverage only. The schema-only SQL migration, restore-drill count coverage, disabled flag, read-only Postgres store, and disabled internal backend routes now exist in separately approved slices, but this fixture contract does not add web API client methods, UI, account switching, auth behavior changes, runtime writes, database seed data, production flag enablement, public or no-login links, lab exchange, uploads/storage, AI/model calls, case packet tables, missing-info tables, routing-decision tables, or PHI behavior.

## Why The Fixtures Exist

The fixtures give lab-directory migration tests, approved store/API/web-display tests, and future acceptance-smoke tests one shared source of synthetic, non-PHI lab-directory data. They reuse the Slice 37 pure persistence row shape, `CaseProofLabDirectoryPersistenceRow`, without creating production seed data.

They are test-only. They are not database seed data. They are not production data. All names and IDs are synthetic.

## Fixture Categories

The helper provides:

- synthetic doctor-office account ID;
- synthetic dental-lab account ID;
- synthetic demo account ID;
- synthetic unmanaged lab entry;
- synthetic verified CaseProof lab entry;
- synthetic pending CaseProof lab entry;
- synthetic revoked CaseProof lab entry;
- synthetic in-house lab entry;
- synthetic deleted lab entry;
- synthetic invalid/negative rows for fail-closed tests.

Default display names include:

```text
Synthetic Doctor Office
Synthetic Dental Lab
Synthetic Unmanaged Lab
Synthetic CaseProof Lab
Synthetic In-House Lab
```

The actual row builders keep display names prefixed with `Synthetic` even when a safe override supplies a different display label.

## Builder Surface

The helper exports:

```ts
syntheticLabDirectoryAccountIds()
buildSyntheticUnmanagedLabRow(overrides?)
buildSyntheticVerifiedCaseProofLabRow(overrides?)
buildSyntheticPendingCaseProofLabRow(overrides?)
buildSyntheticRevokedCaseProofLabRow(overrides?)
buildSyntheticInHouseLabRow(overrides?)
buildSyntheticDeletedLabDirectoryRow(overrides?)
buildSyntheticInvalidLabDirectoryRows()
```

The builders output frozen `CaseProofLabDirectoryPersistenceRow` objects. Valid rows map successfully through `mapCaseProofLabDirectoryRow`; invalid rows are intentionally shaped to fail closed through the same pure mapper.

## Required Invariants

- Every fixture is explicitly synthetic.
- Every default account ID and row ID contains `synthetic`.
- Every valid fixture display name contains `Synthetic`.
- Verified CaseProof lab fixtures use `entry_kind = "caseproof_lab"`, `connection_status = "active"`, `caseproof_verification_status = "verified"`, and a present `linked_caseproof_account_id`.
- Unmanaged lab fixtures are manual-only and not seamless.
- In-house lab fixtures include `owning_account_id`.
- Deleted lab fixtures include `deleted_at` and are never active/selectable/seamless after mapping.
- Invalid fixture rows fail closed through the pure mapper.
- Fixture builders return defensive copies; mutating one fixture must not mutate another.
- The fixture helper remains under `sync-backend/tests/helpers` and is not imported by `sync-backend/src` or web runtime code.
- The schema-only `019_caseproof_lab_directory.sql` file may exist; the fixture helper must still not be imported by runtime, seed, route, config, preflight, PHI-gate, or production script paths.

## Intentionally Forbidden

Fixtures must not contain:

- real lab names;
- real patient names;
- real doctor names;
- real account identifiers;
- DOBs;
- SSNs;
- MRNs;
- raw notes;
- OCR text;
- image or file bytes;
- AI prompt/response fields;
- credentialed URLs;
- payload fields;
- PHI.

## Adoption Proof

Slices 47 through 49 adopt these builders in existing pure lab-directory and routing-decision tests:

- `sync-backend/tests/platformLabDirectoryPersistenceContract.test.ts`
- `sync-backend/tests/platformLabDirectoryMemory.test.ts`
- `sync-backend/tests/platformLabDirectoryApiDto.test.ts`
- `sync-backend/tests/platformCaseProofRoutingDecision.test.ts`

The adoption replaced ad hoc synthetic row/account values with shared builders while keeping those tests pure at the time. The DTO and routing-decision tests map builder rows through the existing pure persistence mapper before exercising the minimized API DTO and routing-decision contracts. The fixture adoption itself did not add a Postgres store, runtime routes, web client methods, UI, config parsing, seed data, production flag enablement, lab exchange, writes, or PHI behavior.

## Import Boundary Hardening

Slice 50 adds `docs/caseproof-lab-directory-import-boundary.md` and `sync-backend/tests/caseproofLabDirectoryImportBoundary.test.ts` to keep this helper test-only. The fixture helper is allowed under `sync-backend/tests/helpers`; imports are limited to pure tests that derive rows or entries through existing pure mappers. Runtime, web runtime, seed, migration, route, config, preflight, PHI-gate, and production script paths must stay free of helper imports and synthetic fixture sentinels.

The import-boundary guard reports only offending file paths and matched tokens. It does not dump file contents, and it does not approve any runtime lab-directory layer.

## Future Use Rule

Any new lab-directory test slice should reuse these fixtures for synthetic tests instead of inventing ad hoc data where safe. Existing pure and approved read-only lab-directory tests should keep using these builders when they need standard synthetic accounts, row shapes, or DTO-ready entries derived through pure mappers. The fixture builders may support future acceptance-smoke tests and existing lab-directory migration/store/API plus approved web-display tests, but they do not approve implementation layers by themselves.
