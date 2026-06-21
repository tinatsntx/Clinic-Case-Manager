# CaseProof External Exchange Draft Persistence Contract

Generated: 2026-06-21

Status: Pure draft persistence contract with schema-only SQL migration. This document and `sync-backend/src/platform/caseProofExternalExchangeDraftPersistenceContract.ts` define a future metadata-only external-exchange draft row and mapper. The table boundary now exists in `020_caseproof_external_exchange_drafts.sql`, but there is no Postgres store, no runtime route behavior, no API client, no UI, no write path, no dispatch, no lab exchange, no status-event write, no lab-acceptance write, no public/no-login link, no upload/storage path, no AI/model call, no production flag enablement, and no PHI behavior.

## Purpose

The route-local parser proof can now validate metadata-only draft request, confirmation, and cancellation bodies. The platform now has the future draft persistence shape and a schema-only table boundary before any store, route consumer, or write behavior exists.

This contract is intentionally pure and runtime-unwired. It is a row-shape and mapping guard for later store/runtime slices, not permission to write a draft, confirm a draft, cancel a draft, dispatch a send, exchange with a lab, or record a status event.

## Row Shape

The future row shape is explicit metadata only:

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

The contract rejects unknown keys, including patient identifiers, notes, OCR text, raw payloads, URLs, tokens, attachment bytes, AI prompt/response data, and delivery provider payloads.

## Invariants

- `created_by_account_id` must match `source_account_id`.
- CaseProof action classes require `delivery_channel=caseproof_internal` and a linked CaseProof lab account.
- Unmanaged action classes require `delivery_channel=manual_staff_handoff` and no linked CaseProof account.
- In-house action classes require `delivery_channel=in_house_internal` and no linked CaseProof account.
- Prepared drafts must not carry terminal timestamps.
- Confirmed drafts require only `confirmed_at`.
- Cancelled drafts require only `cancelled_at`.
- Deleted rows map as inactive.
- Only non-deleted prepared rows map as active.

## Runtime Non-Adoption

The contract returns mapped records with:

- `draftPersistenceAllowed: false`
- `sendDispatchAllowed: false`
- `labExchangeAllowed: false`
- `statusEventWriteAllowed: false`
- `labAcceptanceWriteAllowed: false`
- `writesAllowed: false`
- `publicLinkAllowed: false`
- `attachmentStorageAllowed: false`
- `aiRuntimeAllowed: false`
- `productionPhiEntryAllowed: false`

No runtime source imports this contract. The schema-only migration creates `caseproof_external_exchange_drafts`, but no route, API client, store, service, production preflight, PHI gate, or UI consumes it.

## Verification

`sync-backend/tests/platformCaseProofExternalExchangeDraftPersistenceContract.test.ts` proves the row shape, mapper, account/channel invariants, terminal-state timestamp rules, active/deleted behavior, denied-field posture, and lack of SQL/runtime hooks.

`sync-backend/tests/caseproofExternalExchangeDraftPersistenceContractBoundary.test.ts` proves the contract remains runtime-unwired and that docs describe it as pure metadata-only persistence planning.

`sync-backend/tests/caseproofExternalExchangeDraftMigration.test.ts` proves the schema-only migration creates only `caseproof_external_exchange_drafts`, pins metadata-only columns, constraints, references, and indexes, and excludes PHI-heavy, payload, public-link, attachment, AI, status-event, acceptance, queue, route, flag, and runtime fields.

## Explicit Non-Enablement

This slice does not add a store, route, API client, UI, auth integration change, runtime read, runtime write, draft persistence, send dispatch, lab exchange, lab acceptance, status event, queue job, delivery integration, public/no-login link, upload/storage behavior, AI/model call, production flag enablement, production migration execution, pilot start, or PHI behavior.

The runtime posture remains no dispatch, lab exchange, status-event write, lab-acceptance write, public link, attachment storage, AI runtime, production flag enablement, or PHI behavior.
