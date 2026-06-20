# CaseProof Lab Directory Migration Readiness

Generated: 2026-06-19

Status: readiness package only. This slice documents the future Phase 2 CaseProof lab directory migration and the exact approval phrase required before SQL can be created. It does not add SQL migrations, database schema changes, restore-drill code, runtime routes, store methods, service wiring, UI, auth or config behavior changes, writes, seeds, production flag enablement, public or no-login links, lab exchange, uploads or storage, AI/model calls, or PHI behavior.

## Purpose

The lab directory is the next schema candidate after Phase 1 accounts because future CaseProof routing needs to distinguish:

- verified CaseProof labs;
- unmanaged external labs;
- in-house labs.

This document is not implementation approval. It makes the future migration identity and owner-review language concrete so a later schema-only slice can be approved or rejected without placeholders.

## Current SQL Boundary

The only CaseProof SQL migration currently present is:

- `018_caseproof_accounts.sql`

The only CaseProof tables currently approved are:

- `caseproof_accounts`
- `caseproof_account_memberships`

No `019_caseproof_lab_directory.sql` file exists yet, and this readiness package must not create it.

## Future Migration Identity

Future migration filename:

```text
019_caseproof_lab_directory.sql
```

Future table:

```text
caseproof_lab_directory_entries
```

If another migration is added before the lab directory SQL slice, the future owner-review phrase must use the actual next migration filename everywhere.

## Future Table Shape

The future migration should create only `caseproof_lab_directory_entries`.

Future columns to review before SQL:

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

No case packet, missing-info draft, routing decision, attachment, OCR, AI, raw payload, photo, file-byte, credential, token, public-link, notes, patient, or PHI-heavy columns are approved by this readiness package.

## Future Constraint Expectations

The future SQL slice should document and test these constraints before creation:

- `entry_kind` is controlled to `caseproof_lab`, `unmanaged_lab`, and `in_house_lab`.
- `connection_status` is controlled to `active`, `inactive`, `pending_invite`, `blocked`, and `not_connected`.
- `caseproof_verification_status` is controlled to `verified`, `pending`, `revoked`, and `not_applicable`.
- `caseproof_lab` rows require `linked_caseproof_account_id`.
- `caseproof_lab` rows cannot use `caseproof_verification_status = not_applicable`.
- Non-CaseProof entries must use `caseproof_verification_status = not_applicable`.
- Non-CaseProof entries cannot link a CaseProof account.
- `in_house_lab` rows require `owning_account_id`.
- External `caseproof_lab` and `unmanaged_lab` rows must not use `owning_account_id`.
- Blank `display_name` values fail after trimming.
- `display_name` is never identity proof, authorization input, or a uniqueness boundary.
- `created_by_account_id` is required.
- `synthetic` is explicit.
- `deleted_at` provides soft delete state.
- No global display-name uniqueness is allowed.

Foreign keys, if included in the later SQL slice, should reference only Phase 1 account tables and must preserve account boundaries:

- `created_by_account_id` to `caseproof_accounts(id)`;
- `owning_account_id` to `caseproof_accounts(id)`, when present;
- `linked_caseproof_account_id` to `caseproof_accounts(id)`, when present.

## Future SQL Test Plan

The future SQL implementation slice should include migration tests proving:

- creates only `caseproof_lab_directory_entries`;
- expected columns only;
- valid unmanaged lab inserts;
- valid in-house lab inserts;
- verified CaseProof lab requires linked account;
- CaseProof lab without linked account fails;
- CaseProof lab with `not_applicable` verification status fails;
- non-CaseProof pending, revoked, or verified status fails;
- non-CaseProof linked CaseProof account fails;
- in-house lab without owning account fails;
- external lab with owning account fails;
- blank display name fails;
- soft-delete row allowed;
- display names are not globally unique;
- no case packet, missing-info, routing, attachment, AI, OCR, or file-byte columns;
- Phase 3+ tables still absent.

The later SQL slice must also update restore-drill table-count expectations before any enablement path exists. This readiness slice does not add restore-drill code.

## Pure Row Mapper Preparation

Slice 37 adds a pure future-row mapper in `sync-backend/src/platform/labDirectoryPersistenceContract.ts`, with tests in `sync-backend/tests/platformLabDirectoryPersistenceContract.test.ts` and docs in `docs/caseproof-lab-directory-persistence-contract.md`.

That mapper is not the SQL migration and not a Postgres store. It exists only to make the future `caseproof_lab_directory_entries` row shape and row-to-`LabDirectoryEntry` conversion testable before any schema is created. It does not add SQL, runtime reads or writes, routes, service wiring, UI, auth/config behavior changes, production enablement, or PHI behavior.

## Required Future Approval Phrase

The lab-directory dependency order is summarized in `docs/caseproof-lab-directory-implementation-dependency-matrix.md`. The schema-only migration is the first required implementation step; later flag, store, API, and web display work must not bypass it.

The future SQL slice is blocked until Tina provides this exact identifier-bearing phrase, with the filename changed only if the actual next migration number changes:

```text
Approved: create the schema-only CaseProof migration 019_caseproof_lab_directory.sql for tables caseproof_lab_directory_entries, with no runtime routes, writes, UI, production enablement, or PHI behavior.
```

The approval must name the concrete migration filename and table name in the approval message itself. Approval by reference to this document, approval with placeholders, or approval that omits the filename or table name is insufficient.

## Explicit Non-Goals

This readiness package does not approve or implement:

- SQL migrations;
- database schema changes;
- restore-drill code;
- runtime routes;
- route registration;
- Postgres store methods;
- service wiring;
- UI;
- auth or config behavior changes;
- writes or seeds;
- production flag enablement;
- public or no-login links;
- lab exchange;
- uploads or storage;
- AI/model calls;
- PHI behavior.

## Static Guard

`sync-backend/tests/caseproofLabDirectoryMigrationReadinessDocs.test.ts` proves the readiness and owner-review docs exist, the future migration filename and table are concrete, the exact future approval phrase is documented, the future column/constraint/test checklist is present, the slice says no SQL or runtime behavior is added, and the current migration folder still contains only the approved CaseProof SQL file `018_caseproof_accounts.sql`.
