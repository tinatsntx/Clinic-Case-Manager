# CaseProof External Exchange Draft Persistence Contract

Generated: 2026-06-21

Status: Pure draft persistence contract with schema-only SQL migration and read-only Postgres draft store. This document and `sync-backend/src/platform/caseProofExternalExchangeDraftPersistenceContract.ts` define a metadata-only external-exchange draft row and mapper. The table boundary now exists in `020_caseproof_external_exchange_drafts.sql`, and `sync-backend/src/platform/caseProofPostgresExternalExchangeDraftStore.ts` adds a read-only Postgres draft store for prepared-draft lookups. The store is wired only into app startup and the internal read-only GET draft route. It remains unwired from services, API clients, UI, production gates, dispatch, and exchange behavior. There is no runtime write behavior, no API client, no UI, no write path, no dispatch, no lab exchange, no status-event write, no lab-acceptance write, no public/no-login link, no upload/storage path, no AI/model call, no production flag enablement, and no PHI behavior.

## Purpose

The route-local parser proof can now validate metadata-only draft request, confirmation, and cancellation bodies. The platform now has the draft persistence shape, schema-only table boundary, a read-only prepared-draft store, and a narrow read-only GET route consumer before any write behavior exists.

This contract is intentionally pure, and the store remains limited to read-only runtime use. The read-only store reuses the pure mapper, exposes only prepared-draft lookup/list methods, and is consumed only by the internal GET draft route. It is not permission to write a draft, confirm a draft, cancel a draft, dispatch a send, exchange with a lab, or record a status event.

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

Only the internal GET draft route consumes this contract and the read-only Postgres draft store. No API client, service, production preflight, PHI gate, or UI consumes them. The store is not exported through the pure platform barrel.

## Read-Only Postgres Store

`sync-backend/src/platform/caseProofPostgresExternalExchangeDraftStore.ts` provides a platform-local read-only store for prepared external-exchange drafts.

It exposes only:

- `getPreparedDraftById(sourceAccountId, draftId)`
- `findPreparedDraftByIdempotencyDigest(sourceAccountId, idempotencyKeyDigest)`
- `listPreparedDraftsForSourceAccount(sourceAccountId)`

The store reads only from `caseproof_external_exchange_drafts`, uses an explicit metadata-only column list, filters by `source_account_id`, `draft_state = 'prepared'`, and `deleted_at IS NULL`, reuses `mapCaseProofExternalExchangeDraftRow`, returns frozen defensive copies, and fails closed on missing, invalid, foreign, terminal, deleted, or ambiguous rows.

It does not add runtime write methods, POST route adoption, auth integration changes, API clients, UI, dispatch, lab exchange, status-event writes, lab-acceptance writes, public links, attachment storage, AI calls, production flag enablement, production migration execution, pilot start, or PHI behavior. The boundary remains no runtime write and no exchange behavior.

## Verification

`sync-backend/tests/platformCaseProofExternalExchangeDraftPersistenceContract.test.ts` proves the row shape, mapper, account/channel invariants, terminal-state timestamp rules, active/deleted behavior, denied-field posture, and lack of SQL/runtime hooks.

`sync-backend/tests/caseproofExternalExchangeDraftPersistenceContractBoundary.test.ts` proves the contract remains runtime-unwired and that docs describe it as pure metadata-only persistence planning.

`sync-backend/tests/caseproofExternalExchangeDraftMigration.test.ts` proves the schema-only migration creates only `caseproof_external_exchange_drafts`, pins metadata-only columns, constraints, references, and indexes, and excludes PHI-heavy, payload, public-link, attachment, AI, status-event, acceptance, queue, route, flag, and runtime fields.

`sync-backend/tests/platformPostgresExternalExchangeDraftStore.test.ts` proves the read-only Postgres draft store uses explicit columns, source-account predicates, prepared/deleted filters, pure mapper reuse, duplicate/ambiguous fail-closed behavior, frozen outputs, no denied fields, no write SQL, and no runtime wiring beyond the approved app-startup/internal read-only GET draft route seam.

`sync-backend/tests/caseproofPostgresExternalExchangeDraftStoreBoundary.test.ts` proves the read-only store is wired only to app startup and the internal GET route seam, stays out of services, web runtime, config, platform barrel exports, production gates, and write or exchange behavior.

## Explicit Non-Enablement

This slice now includes only the read-only Postgres draft store plus the internal GET draft read route. It does not add an API client, UI, auth integration change, runtime write, draft write persistence, send dispatch, lab exchange, lab acceptance, status event, queue job, delivery integration, public/no-login link, upload/storage behavior, AI/model call, production flag enablement, production migration execution, pilot start, or PHI behavior.

The runtime posture remains no dispatch, lab exchange, status-event write, lab-acceptance write, public link, attachment storage, AI runtime, production flag enablement, or PHI behavior.
