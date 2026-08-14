# CaseProof External Exchange Draft Migration Readiness

The later synthetic-only migration `031_caseproof_synthetic_trial_follow_up_retests.sql` is outside this exchange-draft slice. Its table is documented in `docs/caseproof-bounded-follow-up-retest.md`; real exchange, sending, production, uploads, public links, AI, and PHI behavior remain closed.

Generated: 2026-06-21

Status: schema-only migration implemented. This document defines the schema-only migration boundary for external exchange draft rows. It adds only `sync-backend/src/db/migrations/020_caseproof_external_exchange_drafts.sql` plus static SQL and restore-drill count coverage. It does not add Postgres store methods, route consumers, API clients, UI, runtime reads, runtime writes, dispatch, lab exchange, status-event writes, lab-acceptance writes, public links, attachment storage, AI runtime, production flag enablement, production migration execution, or PHI behavior.

## Purpose

Slice 110 added the pure external exchange draft persistence row-shape and mapper contract. Slice 111 then proved hostile enabled POST bodies fail closed across all three synthetic draft routes. This slice makes the external exchange draft table boundary concrete as schema-only SQL before any store, route consumer, runtime read, or runtime write exists.

This schema package is not an idle owner-wait gate. Tina has standing approval recorded for continued small verified slices. Later implementation slices may add store or route behavior only when they name the concrete operational scope and pass their own runtime gates.

## Current SQL Boundary

The CaseProof SQL migrations currently present are:

- `018_caseproof_accounts.sql`
- `019_caseproof_lab_directory.sql`
- `020_caseproof_external_exchange_drafts.sql`

The CaseProof tables currently present are:

- `caseproof_accounts`
- `caseproof_account_memberships`
- `caseproof_lab_directory_entries`
- `caseproof_external_exchange_drafts`

The external exchange draft table exists only as schema. No store, route consumer, runtime read, runtime write, dispatch, exchange, status event, public link, attachment, AI, production flag enablement, production migration execution, or PHI behavior exists.

## Migration Identity

Migration filename:

```text
020_caseproof_external_exchange_drafts.sql
```

Table:

```text
caseproof_external_exchange_drafts
```

The SQL slice creates only this table. Exchange persistence, status-event persistence, lab-acceptance persistence, attachment persistence, AI persistence, public-link persistence, and production PHI storage remain separate future gates.

## Table Shape

The table shape matches the pure Slice 110 row contract:

- `id`
- `created_by_account_id`
- `source_account_id`
- `target_lab_id`
- `target_lab_directory_entry_id`
- `linked_caseproof_account_id`
- `reviewed_packet_id`
- `routing_decision_id`
- `routing_decision_version`
- `packet_review_version`
- `action_class`
- `delivery_channel`
- `draft_state`
- `idempotency_key_digest`
- `synthetic`
- `created_at`
- `updated_at`
- `confirmed_at`
- `cancelled_at`
- `deleted_at`

No patient, note, OCR, raw payload, provider payload, delivery payload, webhook, URL, public-link, token, credential, attachment, file-byte, image, AI prompt, AI response, AI model, lab response, acceptance, hold, status body, or PHI-heavy column is part of this readiness package.

## Constraint Expectations

The schema-only migration enforces these metadata-only constraints:

- `created_by_account_id` must match `source_account_id`.
- `action_class` is controlled to `caseproof_packet_submission`, `caseproof_missing_info_request`, `unmanaged_manual_packet_handoff`, `unmanaged_missing_info_request`, and `in_house_status_handoff`.
- `delivery_channel` is controlled to `caseproof_internal`, `manual_staff_handoff`, and `in_house_internal`.
- `draft_state` is controlled to `prepared`, `confirmed`, and `cancelled`.
- CaseProof action classes require `delivery_channel = caseproof_internal`.
- CaseProof action classes require `linked_caseproof_account_id`.
- Unmanaged action classes require `delivery_channel = manual_staff_handoff`.
- Unmanaged action classes must not carry `linked_caseproof_account_id`.
- In-house action classes require `delivery_channel = in_house_internal`.
- In-house action classes must not carry `linked_caseproof_account_id`.
- Prepared drafts must not carry `confirmed_at` or `cancelled_at`.
- Confirmed drafts require `confirmed_at` and must not carry `cancelled_at`.
- Cancelled drafts require `cancelled_at` and must not carry `confirmed_at`.
- `synthetic` is explicit.
- `deleted_at` provides soft delete state.
- Idempotency is metadata-only through `idempotency_key_digest`.

Foreign keys should preserve existing account and lab-directory boundaries:

- `created_by_account_id` to `caseproof_accounts(id)`;
- `source_account_id` to `caseproof_accounts(id)`;
- `target_lab_directory_entry_id` to `caseproof_lab_directory_entries(id)`;
- `linked_caseproof_account_id` to `caseproof_accounts(id)`, when present.

The future migration must not use display names as identity, permission, uniqueness, or routing boundaries.

## SQL Test Coverage

`sync-backend/tests/caseproofExternalExchangeDraftMigration.test.ts` proves:

- creates only `caseproof_external_exchange_drafts`;
- expected columns only;
- valid prepared CaseProof draft insert;
- valid prepared unmanaged draft insert;
- valid prepared in-house draft insert;
- created-by account must equal source account;
- CaseProof action without linked CaseProof account fails;
- CaseProof action with non-CaseProof delivery channel fails;
- unmanaged action with linked CaseProof account fails;
- unmanaged action with non-manual delivery channel fails;
- in-house action with linked CaseProof account fails;
- in-house action with non-in-house delivery channel fails;
- prepared draft with terminal timestamps fails;
- confirmed draft without `confirmed_at` fails;
- confirmed draft with `cancelled_at` fails;
- cancelled draft without `cancelled_at` fails;
- cancelled draft with `confirmed_at` fails;
- soft-delete row allowed;
- idempotency key digest is metadata-only;
- no patient, note, OCR, raw payload, URL, token, attachment, AI, status body, acceptance body, or PHI-heavy columns;
- no lab-exchange, status-event, lab-acceptance, public-link, attachment, AI, or production PHI tables are added as side effects;
- restore-drill count expectations include the future table before any runtime enablement.

## Explicit Non-Enablement

This schema package does not approve or implement:

- production migration execution;
- Postgres store methods;
- route consumers;
- API clients;
- UI;
- auth or config behavior changes;
- runtime reads or runtime writes;
- dispatch or delivery integration;
- lab exchange;
- status-event writes;
- lab-acceptance writes;
- public or no-login links;
- uploads or storage;
- AI/model calls;
- production flag enablement;
- PHI behavior.

## Static Guard

`sync-backend/tests/caseproofExternalExchangeDraftMigrationReadinessDocs.test.ts` proves this schema doc names the concrete migration and table, pins the expected metadata-only columns and constraints, keeps the current SQL boundary at `018_caseproof_accounts.sql`, `019_caseproof_lab_directory.sql`, and `020_caseproof_external_exchange_drafts.sql`, and confirms the external exchange draft SQL table exists only as schema.
