# CaseProof External Exchange Draft Persistence Contract

Generated: 2026-06-21

Status: Pure draft persistence contract with schema-only SQL migration, read-only GET route adoption, isolated Postgres prepared-draft create proof, narrow create-draft POST route adoption proof, dedicated transaction-connection hardening, and one approved terminal draft transition update proof. This document and `sync-backend/src/platform/caseProofExternalExchangeDraftPersistenceContract.ts` define a metadata-only external-exchange draft row and mapper. The table boundary exists in `020_caseproof_external_exchange_drafts.sql`, and `sync-backend/src/platform/caseProofPostgresExternalExchangeDraftStore.ts` now provides prepared-draft lookup/list methods, a store-level `createPreparedDraftIfAbsent` method, and a single account-scoped terminal transition update. The store remains wired into app startup, the internal read-only GET draft route, the create-draft POST route after sanitized prepared-draft preflight, and confirm/cancel terminal transitions only after sanitized terminal-transition metadata. There is no API client, no UI, no dispatch, no lab exchange, no status-event write, no lab-acceptance write, no public/no-login link, no upload/storage path, no AI/model call, no production flag enablement, and no PHI behavior.

## Purpose

The route-local parser proof can validate metadata-only draft request, confirmation, and cancellation bodies. The platform now has the draft persistence shape, schema-only table boundary, a prepared-draft store, a narrow read-only GET route consumer, an isolated store-level create proof, a narrow create-draft POST route adoption proof after sanitized prepared-draft preflight, and a narrow confirm/cancel terminal transition write proof after sanitized terminal-transition metadata.

This contract is intentionally narrow. The store reuses the pure mapper, exposes prepared-draft lookup/list methods for the internal GET draft route, exposes `createPreparedDraftIfAbsent` for the store-level proof plus the single create-draft POST route call after sanitized preflight, and exposes `transitionPreparedDraftToTerminalState` for one account-scoped terminal state update after the pure terminal transition evaluator allows the metadata-only candidate. It is not permission to dispatch a send, exchange with a lab, or record a status event.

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

Only the internal GET draft route, the create-draft POST route after sanitized prepared-draft preflight, and the confirm/cancel POST routes after sanitized terminal-transition metadata consume this contract and the Postgres draft store at runtime. No API client, service, production preflight, PHI gate, or UI consumes the create or terminal transition methods. The store is not exported through the pure platform barrel.

## Postgres Draft Store

`sync-backend/src/platform/caseProofPostgresExternalExchangeDraftStore.ts` provides a platform-local store for prepared external-exchange drafts.

It exposes these read methods:

- `getPreparedDraftById(sourceAccountId, draftId)`
- `findPreparedDraftByIdempotencyDigest(sourceAccountId, idempotencyKeyDigest)`
- `listPreparedDraftsForSourceAccount(sourceAccountId)`

The store reads only from `caseproof_external_exchange_drafts`, uses an explicit metadata-only column list, filters by `source_account_id`, `draft_state = 'prepared'`, and `deleted_at IS NULL`, reuses `mapCaseProofExternalExchangeDraftRow`, returns frozen defensive copies, and fails closed on missing, invalid, foreign, terminal, deleted, or ambiguous rows.

It also exposes the store-level prepared-draft create method:

- `createPreparedDraftIfAbsent(candidate)`

That method accepts only an already-derived metadata-only candidate, validates the candidate through the pure mapper before querying, opens a transaction on a dedicated leased Postgres client when the injected client provides `connect()`, obtains a `pg_advisory_xact_lock` scoped to `(source_account_id, idempotency_key_digest)`, checks active prepared rows, fails closed on invalid rows, duplicate active rows, or same-digest metadata conflicts, inserts exactly one explicit-column `prepared` row when no active match exists, maps the returned row through the pure mapper, releases the leased client in `finally`, and returns only `created`, `idempotent_existing`, or `blocked` with a frozen mapped draft or `null`.

It also exposes the terminal draft transition method:

- `transitionPreparedDraftToTerminalState(candidate)`

That method accepts only an already-derived metadata-only terminal candidate, opens a transaction, performs exactly one `UPDATE caseproof_external_exchange_drafts ... RETURNING` scoped by `source_account_id`, `id`, `draft_state = 'prepared'`, the stale-version guard `updated_at`, null terminal timestamps, `deleted_at IS NULL`, and `synthetic = TRUE`, and maps the returned terminal row through the pure mapper. Zero rows, multiple rows, invalid rows, foreign rows, stale versions, already-terminal rows, deleted rows, non-synthetic rows, and mismatched terminal states return only `blocked` with `null`.

It adds only the create-draft POST route adoption proof after sanitized prepared-draft preflight and the confirm/cancel terminal transition write proof after sanitized terminal-transition metadata. It does not add auth integration changes, API clients, UI, dispatch, lab exchange, status-event writes, lab-acceptance writes, public links, attachment storage, AI calls, production flag enablement, production migration execution, pilot start, or PHI behavior. The route boundary remains no dispatch and no exchange behavior.

## Verification

`sync-backend/tests/platformCaseProofExternalExchangeDraftPersistenceContract.test.ts` proves the row shape, mapper, account/channel invariants, terminal-state timestamp rules, active/deleted behavior, denied-field posture, and lack of SQL/runtime hooks.

`sync-backend/tests/caseproofExternalExchangeDraftPersistenceContractBoundary.test.ts` proves the contract remains runtime-unwired and that docs describe it as pure metadata-only persistence planning.

`sync-backend/tests/caseproofExternalExchangeDraftMigration.test.ts` proves the schema-only migration creates only `caseproof_external_exchange_drafts`, pins metadata-only columns, constraints, references, and indexes, and excludes PHI-heavy, payload, public-link, attachment, AI, status-event, acceptance, queue, route, flag, and runtime fields.

`sync-backend/tests/platformPostgresExternalExchangeDraftStore.test.ts` proves the Postgres draft store uses explicit columns, source-account predicates, prepared/deleted filters, pure mapper reuse, duplicate/ambiguous fail-closed behavior, frozen outputs, no denied fields, one store-level explicit insert path, one account-scoped terminal transition update path, dedicated-client transaction/advisory-lock idempotency proof, rollback/release behavior, and no runtime wiring beyond the approved app-startup/internal read-only GET draft route seam, the single create-draft POST route call after sanitized preflight, and the confirm/cancel terminal transition write call after sanitized terminal-transition metadata.

`sync-backend/tests/caseproofPostgresExternalExchangeDraftStoreBoundary.test.ts` proves the store is wired only to app startup, the internal GET route seam, the create-draft POST route call after sanitized preflight, and the confirm/cancel terminal transition call after sanitized terminal metadata, stays out of services, web runtime, config, platform barrel exports, production gates, and exchange behavior.

## Explicit Non-Enablement

This slice now includes the Postgres draft store read helpers, the internal GET draft read route, the isolated store-level prepared-draft create proof, the narrow create-draft POST route adoption proof, and the narrow confirm/cancel terminal draft transition write proof. It does not add an API client, UI, auth integration change, send dispatch, lab exchange, lab acceptance, status event, queue job, delivery integration, public/no-login link, upload/storage behavior, AI/model call, production flag enablement, production migration execution, pilot start, or PHI behavior.

The runtime posture remains no dispatch, lab exchange, status-event write, lab-acceptance write, public link, attachment storage, AI runtime, production flag enablement, or PHI behavior.
