# CaseProof Lab Directory Migration Readiness

The later synthetic-only migration `031_caseproof_synthetic_trial_follow_up_retests.sql` is outside this lab-directory slice. Its table is documented in `docs/caseproof-bounded-follow-up-retest.md`; it does not authorize lab-directory runtime, exchange, production, or PHI behavior.

Generated: 2026-06-19

Updated: 2026-06-20

Status: schema-only SQL migration implemented after Tina provided the exact approval phrase. This slice adds `019_caseproof_lab_directory.sql` and metadata-only restore-drill count coverage for `caseproof_lab_directory_entries`. The repository also contains `022_caseproof_synthetic_trial_onboarding_progress.sql` as an authorized local/test/dev synthetic capability under an existing production-forbidden runtime gate; that file does not record or authorize a production migration run. This slice does not add runtime routes, store methods, service wiring, UI, auth or config behavior changes, writes, seeds, production flag enablement, production migration execution, public or no-login links, lab exchange, uploads or storage, AI/model calls, or PHI behavior.

## Purpose

The lab directory is the next schema candidate after Phase 1 accounts because future CaseProof routing needs to distinguish:

- verified CaseProof labs;
- unmanaged external labs;
- in-house labs.

This document started as the owner-review readiness package. After the exact approval phrase was supplied, it now records the schema-only implementation boundary for the Phase 2 table while keeping all runtime layers separately gated.

## Current SQL Boundary

The CaseProof SQL migrations currently present are:

- `018_caseproof_accounts.sql`
- `019_caseproof_lab_directory.sql`
- `020_caseproof_external_exchange_drafts.sql`
- `022_caseproof_synthetic_trial_onboarding_progress.sql` (local/test/dev synthetic only)

The CaseProof tables currently approved are:

- `caseproof_accounts`
- `caseproof_account_memberships`
- `caseproof_lab_directory_entries`
- `caseproof_external_exchange_drafts`
- `caseproof_synthetic_trial_onboarding_progress` (local/test/dev synthetic only)

No CaseProof case-packet, separate missing-info draft, routing-decision, attachment, AI-review, public-link, lab-exchange, write-path, seed, route, UI, or production enablement schema is approved by this migration.

## Migration Identity

Migration filename:

```text
019_caseproof_lab_directory.sql
```

Table:

```text
caseproof_lab_directory_entries
```

## Table Shape

The migration creates only `caseproof_lab_directory_entries`.

Columns:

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

No case packet, missing-info draft, routing decision, attachment, OCR, AI, raw payload, photo, file-byte, credential, token, public-link, notes, patient, or PHI-heavy columns are approved by this schema slice.

## Constraint Expectations

The SQL migration documents and tests these constraints:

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

Foreign keys reference only Phase 1 account tables and preserve account boundaries:

- `created_by_account_id` to `caseproof_accounts(id)`;
- `owning_account_id` to `caseproof_accounts(id)`, when present;
- `linked_caseproof_account_id` to `caseproof_accounts(id)`, when present.

## SQL Test Plan

The SQL implementation slice includes migration tests proving:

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
- unrelated later-phase tables still absent.

This SQL slice also updates restore-drill table-count expectations before any enablement path exists. The restore proof remains count-only and metadata-only.

## Pure Row Mapper Preparation

Slice 37 added a pure future-row mapper in `sync-backend/src/platform/labDirectoryPersistenceContract.ts`, with tests in `sync-backend/tests/platformLabDirectoryPersistenceContract.test.ts` and docs in `docs/caseproof-lab-directory-persistence-contract.md`.

That mapper is not a Postgres store and remains unwired from runtime. It made the `caseproof_lab_directory_entries` row shape and row-to-`LabDirectoryEntry` conversion testable before the schema was created, and now matches the approved table shape. It does not add runtime reads or writes, routes, service wiring, UI, auth/config behavior changes, production enablement, or PHI behavior.

## Recorded Approval Phrase

The lab-directory dependency order is summarized in `docs/caseproof-lab-directory-implementation-dependency-matrix.md`. The schema-only migration was the first required implementation step; later flag, store, API, and web display work must not bypass the implemented schema and restore-drill count boundary.

Tina provided this exact identifier-bearing phrase before implementation began:

```text
Approved: create the schema-only CaseProof migration 019_caseproof_lab_directory.sql for tables caseproof_lab_directory_entries, with no runtime routes, writes, UI, production enablement, or PHI behavior.
```

The approval named the concrete migration filename and table name in the approval message itself. Approval by reference to this document, approval with placeholders, or approval that omits the filename or table name remains insufficient for later schema slices.

## Explicit Non-Goals

This schema slice does not approve or implement:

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

It implements only the approved SQL migration and metadata-only restore-drill count coverage.

## Static Guard

`sync-backend/tests/caseproofLabDirectoryMigrationReadinessDocs.test.ts` proves the readiness and owner-review docs exist, the migration filename and table are concrete, the exact approval phrase is documented, the column/constraint/test checklist is present, and this slice says no runtime behavior is added. Later bounded synthetic migrations, including `031_caseproof_synthetic_trial_follow_up_retests.sql`, are separate contracts and do not alter the lab-directory boundary.
