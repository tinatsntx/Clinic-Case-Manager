# CaseProof External Exchange Draft Write Scope Plan

Generated: 2026-06-21

Status: Draft-write scope planning plus isolated store-level create proof, narrow create-draft POST adoption proof, read-only/synthetic post-write readback proof, and dedicated transaction-connection hardening; route-level server-derived draft-write context/readiness, route-level draft-preparation handoff proof, route-level draft assembly proof, pure draft server-facts proof, route-level draft server-facts readiness proof, route-level draft server fact-source plan adoption, route-level sanitized draft server fact-derivation proof, route-level sanitized draft server-facts assembly proof, route-level sanitized draft-preparation proof, and route-level sanitized prepared-draft preflight proof only. This document defines the prepared-draft write boundary after the pure Slice 118 preparation candidate contract, records that the Postgres draft store now implements `createPreparedDraftIfAbsent`, records that the route now implements only the create-draft POST route write adoption proof, and records that readback happens only through the existing read-only internal GET draft seam. The create-draft POST route may return metadata-only readiness, metadata-only draft-preparation handoff proof, metadata-only draft assembly proof, metadata-only draft server-facts readiness proof, metadata-only draft server fact-source plan proof, sanitized `draftServerFactDerivation` proof, sanitized `draftServerFacts` proof, sanitized `draftPreparation` proof, sanitized `draftPreflight` proof, one sanitized create-draft POST prepared-row persistence proof, and one sanitized `draftWrite` proof after preflight. The route calls `createPreparedDraftIfAbsent` from the create-draft POST route only after sanitized prepared-draft preflight. The written synthetic prepared row can be read back only through `GET /v1/caseproof/external-exchange/drafts/:draftId` as minimized `policy` plus `draftRead`. The draft server-facts, preparation, and prepared-draft preflight contracts are route-consumed only for metadata proof; the draft server fact-source and fact-derivation contracts are route-consumed only as metadata-only planning/proof output. This slice does not implement API client, UI, production flag enablement, dispatch, lab exchange, status-event write, lab-acceptance write, public link, attachment storage, AI/model call, pilot start, broader POST route draft persistence, terminal draft writes, or PHI behavior.

## Purpose

Slice 118 proved a pure prepared-draft candidate can be evaluated from metadata-only facts: request-body schema result, strict draft request body, eligible send non-dispatch result, active source-account scope, server-derived draft context, and the pure draft persistence mapper.

The next risky boundary is not dispatch or exchange. It is the first moment where a prepared draft row can be written. This plan records what that store-level write is allowed to mean and keeps route adoption separate.

This planning slice answers only this static question:

```text
If the platform writes a prepared external-exchange draft, what is the narrowest allowed scope?
```

The current implementation is permission only for the isolated store method and the single post-preflight route call. It is not permission for confirm/cancel route writes, dispatch, exchange, accept, hold, send, notify, expose a public link, upload/store files, call AI, enable production flags, or process PHI.

## Current Runtime Boundary

The current runtime boundary remains:

- disabled external-exchange routes return `404` before auth and body parsing while `CASEPROOF_EXTERNAL_EXCHANGE_ENABLED=false`;
- enabled synthetic POST draft candidates return only sanitized route-policy and parser summaries after auth, operator-or-stricter role, no query metadata, exactly one active membership, and allowed route policy; enabled synthetic POST create-draft requests can return one sanitized `draftWrite` result after preflight;
- metadata-only readiness remains separate from the later sanitized `draftWrite` result;
- the create-draft POST route may return metadata-only readiness, metadata-only draft-preparation handoff proof, metadata-only draft assembly proof, metadata-only draft server-facts readiness proof, metadata-only draft server fact-source plan proof, sanitized `draftServerFactDerivation` proof, sanitized `draftServerFacts` proof, sanitized `draftPreparation` proof, sanitized `draftPreflight` proof, and sanitized `draftWrite` proof;
- enabled synthetic GET draft reads are internal read-only and call only `getPreparedDraftById(activeAccountScope.accountId, requestedDraftId)`;
- the Postgres draft store exposes prepared-draft lookup/list methods and the isolated `createPreparedDraftIfAbsent` method;
- the pure prepared-draft candidate contract is imported only by the external-exchange route for sanitized draft-preparation metadata after server-facts assembly; it omits the prepared-draft candidate payload from the response and is not imported by app startup, services, stores, web runtime, config, migrations, production gates, or deployment files;
- the pure draft-write readiness contract is imported only by the external-exchange route and returns route-level server-derived draft-write context/readiness only;
- the pure draft-preparation handoff contract is imported only by the external-exchange route and reports that the route has server-derived active account scope plus a strict draft request body, while the send contract result, server draft context, pure preparation candidate, prepared-draft preflight, and store write call are still unavailable;
- the pure draft assembly contract is imported only by the external-exchange route and reports that the route has server-derived active account scope plus a strict draft request body; after sanitized server-facts assembly, the route can feed only internal ready facts into draft assembly so preparation input is ready without calling preparation, preflight, or store writes;
- the pure draft server-facts readiness contract is imported only by the external-exchange route and identifies `server_routing_decision`, `packet_review`, `verified_lab_lookup`, and `server_draft_context` as required source labels while reporting those facts unavailable at the readiness layer;
- the pure draft server fact-source contract is imported only by the external-exchange route as metadata-only source-plan proof and names backend-owned derivation families for `decideCaseProofRouting`, `reviewCasePacketWithTemplate`, the approved read-only lab-directory store, and server-generated draft context without calling those helpers or enabling live lookup;
- the pure draft server fact-derivation contract is imported only by the external-exchange route as sanitized source-derivation proof after injected backend source retrieval; it strips routing decision, packet review, verified-lab lookup, and server draft-context payloads from the response, and does not call source helpers or lab-directory store lookups directly from the route;
- the pure draft server-facts contract is route-consumed only for sanitized metadata assembly and can assemble an eligible send-contract result plus strict server draft context only from already-derived server routing, packet-review, verified-lab lookup, and draft-context facts;
- the pure draft preparation contract is route-consumed only for sanitized metadata proof;
- the prepared-draft preflight contract is route-consumed only for sanitized `draftPreflight` metadata after sanitized draft preparation, using a read-side active prepared-draft digest lookup and omitting candidate/existing draft payloads;
- only the create-draft POST route may persist one metadata-only prepared draft row after preflight;
- post-write readback is limited to the existing read-only internal GET draft seam and returns only minimized `policy` plus `draftRead`;
- confirm and cancel POST routes remain parser-only and receive no write-capable store;
- no service, API client, UI, production gate, deployment file, or script calls the store write method;
- POST route draft-write adoption is limited to sanitized prepared-row creation only.

## Prepared-Draft Write Scope

The prepared-draft write scope is limited to creating one metadata-only `prepared` row in `caseproof_external_exchange_drafts`.

The future write must be derived from:

- backend-authenticated request context and server-derived source account identity;
- exactly one active, non-deleted account membership with operator-or-stricter role;
- backend-derived actor/user/role metadata from that membership when audit provenance is needed, never client-supplied actor/account/role fields;
- server-derived active source account scope;
- route-policy result for the documented `POST /v1/caseproof/external-exchange/drafts` candidate;
- route-local parser proof result for `caseproof.externalExchangeDraftRequest.v1`;
- eligible pure external exchange/send non-dispatch result;
- pure prepared-draft candidate result from `evaluateCaseProofExternalExchangeDraftPreparationContract`;
- server-created draft ID;
- server-derived idempotency-key digest, never the raw idempotency key;
- server timestamps.

The existing row field `created_by_account_id` is account provenance and must equal `source_account_id`. It is not user-level actor provenance. A later implementation that claims user actor provenance must add a metadata-safe audit path or explicit actor field in a separately scoped slice.

The write may persist only the existing metadata row fields from the schema-only table:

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

For this first write proof, the row must be `draft_state = prepared`, `confirmed_at = null`, `cancelled_at = null`, `deleted_at = null`, and `synthetic = true` unless a later PHI/production scope explicitly changes that posture.

## Required Fail-Closed Rules

Any future prepared-draft write must fail closed when:

- `CASEPROOF_EXTERNAL_EXCHANGE_ENABLED=false`;
- auth is missing or actor role is below operator;
- account scope is missing, inactive, invalid, ambiguous, duplicated, or not the source account;
- query metadata is present;
- the request body is missing, malformed, oversized, unsupported, risky, or PHI-shaped;
- the body schema is not `caseproof.externalExchangeDraftRequest.v1`;
- the route-policy result is not allowed;
- the send non-dispatch result is ineligible;
- the prepared-draft candidate is blocked;
- action class, delivery channel, lab-directory entry, linked CaseProof account, routing decision, packet review, or source account values disagree across the server-derived facts;
- an idempotency-key digest matches more than one active prepared draft;
- an existing matching active prepared draft disagrees with the new candidate metadata;
- an idempotency digest lookup cannot distinguish no active match, exactly one active match, and ambiguous active matches;
- client-supplied account, actor, user, role, membership, or audit fields are present;
- the candidate attempts to store raw idempotency keys, raw request bodies, raw payloads, notes, OCR text, patient identifiers, URLs, tokens, files, attachment names, AI prompt/response fields, delivery payloads, lab responses, public-link fields, or free-form PHI.

Identical idempotent retries must return the existing metadata-only prepared draft or a documented no-op response. A same-digest request with different stable metadata must return a safe blocked/conflict result. Duplicate or ambiguous active prepared drafts must not be resolved by guessing. A later implementation may return a safe blocked/conflict reason, but it must not dispatch, exchange, update terminal rows, or silently pick one row.

## Explicit Non-Scope

The prepared-draft write is not:

- draft confirmation;
- draft cancellation;
- send dispatch;
- lab exchange;
- status-event write;
- lab acceptance or hold;
- missing-info send;
- public/no-login link issuance;
- attachment upload, download, preview, or storage;
- AI/model invocation;
- AI prompt, response, or result storage;
- web API client behavior;
- web UI behavior;
- account switching or account-scoped case authorization;
- production migration execution;
- production flag enablement;
- pilot start;
- production PHI entry.

Those remain separate tracked gates.

## Store-Level Proof Now Required

The store-level create proof must prove:

1. Disabled `404` still happens before auth and body parsing while the external-exchange flag is false.
2. Query metadata still fails before account lookup and before parser proof.
3. Active account scope still fails before parser proof when missing, inactive, ambiguous, invalid, or below operator.
4. Valid metadata-only bodies from the wrong documented body class still fail closed.
5. Hostile, risky, unsupported, and PHI-shaped bodies still fail closed without echoing body content.
6. The write method reads and writes only `caseproof_external_exchange_drafts`.
7. The write method uses an explicit column list and returns minimized metadata only.
8. The write method reuses the pure mapper and validates the mapped row before returning.
9. Duplicate or ambiguous active prepared drafts fail closed.
10. The write method uses either a unique partial index for one active prepared draft per `(source_account_id, idempotency_key_digest)` or a transaction/lock proof that prevents duplicate active prepared rows under concurrency, with `BEGIN`, advisory lock, read, insert, `COMMIT`, and `ROLLBACK` running on the same leased Postgres client when a pool is injected.
11. Identical retries return the existing metadata-only prepared draft, while same-digest metadata mismatches return a safe conflict without writing, dispatching, or updating terminal rows.
12. No route, service, API client, UI, config, production gate, deployment file, or script gains dispatch, lab exchange, status-event write, lab-acceptance write, public link, attachment storage, AI runtime, production flag enablement, or PHI behavior.

`createPreparedDraftIfAbsent` satisfies the store-level portion with explicit SQL columns, pure mapper reuse, duplicate and metadata-mismatch fail-closed behavior, and a dedicated-client transaction/advisory-lock strategy. The create-draft POST route may call `createPreparedDraftIfAbsent` only after sanitized prepared-draft preflight, and POST route draft-write adoption is limited to sanitized prepared-row creation only.

`caseProofExternalExchangeDraftWriteReadinessContract` satisfies only the route-level server-derived draft-write context/readiness step. It proves the create-draft route can expose a minimized `draftWriteReadiness` object after route policy and parser proof, while still requiring server-derived draft context, pure preparation, prepared-draft preflight, and the later sanitized `draftWrite` proof.

This remains route-level server-derived draft-write context/readiness only; metadata-only readiness remains separate from the later sanitized `draftWrite` result.

`caseProofExternalExchangeDraftPreparationHandoffContract` satisfies only the route-level draft-preparation handoff proof. It proves the create-draft route can expose a minimized `draftPreparationHandoff` object after route policy, server-derived active account scope, and strict draft request-body proof. Later server-facts and preparation route adoption can satisfy the pure input chain before sanitized prepared-draft preflight and the sanitized route write proof.

`caseProofExternalExchangeDraftAssemblyContract` satisfies only the route-level draft assembly proof. It proves the create-draft route can expose a minimized `draftAssembly` object after route policy, server-derived active account scope, and strict draft request-body proof. After server-facts route adoption, the route can feed only the internal pure server-facts result into draft assembly so `preparation_input_ready` is visible without exposing the raw fact payloads. The route may call the pure preparation contract only for sanitized metadata proof before sanitized preflight and the later `draftWrite` proof.

The draft server-facts contract satisfies only the metadata-only fact-assembly proof. It can produce an eligible non-dispatch send-contract result and strict server draft context after sanitized source derivation, and it proves those facts can feed draft assembly and the pure preparation contract. The contract is consumed only by the external-exchange route for sanitized metadata assembly before the later `draftWrite` proof.

`caseProofExternalExchangeDraftServerFactsReadinessContract` satisfies only the route-level source-identification step before server-facts adoption. It proves the create-draft route can expose a minimized `draftServerFactsReadiness` object naming the required server routing decision, packet review, verified-lab lookup, and server draft-context sources while still reporting those facts unavailable at the readiness layer. The server-facts assembler and pure preparation contracts are route-consumed only for sanitized metadata proof before sanitized preflight and the later `draftWrite` proof.

The server-facts assembler contract is route-consumed only for metadata assembly.

`caseProofExternalExchangeDraftServerFactSourcesContract` satisfies only the route-level backend-owned source-plan adoption step before the route consumes server facts. It lets the create-draft parser-proof route expose a minimized `draftServerFactSources` object naming `decideCaseProofRouting`, `reviewCasePacketWithTemplate`, approved read-only lab-directory lookup, and server-generated draft context as source families while rejecting client-provided source facts. It calls none of those helpers, performs no live lookup, and keeps route output minimized before later sanitized preflight and `draftWrite` proof.

`caseProofExternalExchangeDraftServerFactDerivationContract` satisfies only the backend-owned source-fact derivation proof before server-facts assembly. It derives compact routing decision, packet review, verified-lab lookup, and strict server draft-context facts from pure helpers and trusted synthetic inputs, while rejecting client-provided source facts, raw idempotency-key echo, PHI-shaped fields, packet detail leakage, and cross-scope mismatches. The create-draft route consumes it only through an injected backend source retriever and returns minimized `draftServerFactDerivation` metadata without the derived fact payloads. It performs no live lookup or Postgres query from the route.

`caseProofExternalExchangeDraftPreparationContract` is route-consumed only after sanitized server-facts assembly. The create-draft route returns minimized `draftPreparation` metadata, omits the prepared-draft candidate payload, and can feed sanitized prepared-draft preflight before the later `draftWrite` proof.

The prepared-draft preflight contract is route-consumed only for sanitized `draftPreflight` metadata after sanitized draft preparation. the create-draft POST route may call `createPreparedDraftIfAbsent` only after sanitized prepared-draft preflight. POST route draft-write adoption is limited to sanitized prepared-row creation only.

## Static Guard

`sync-backend/tests/caseproofExternalExchangeDraftWriteScopePlanDocs.test.ts` proves this plan and owner-review checklist exist, preserve the current one-write runtime boundary, define only the narrow prepared-draft write scope, allow the single Postgres store method, allow the single create-draft POST route call after sanitized preflight, allow route-level server-derived draft-write context/readiness plus route-level draft-preparation handoff proof plus route-level draft assembly proof plus route-level draft server-facts readiness proof plus route-level draft server fact-source plan adoption plus route-level sanitized draft server fact-derivation proof plus route-level sanitized draft server-facts assembly proof plus route-level sanitized draft-preparation proof plus route-level sanitized prepared-draft preflight proof plus sanitized `draftWrite` proof, and keep services, API clients, UI, config, production gates, deployment files, and scripts free of draft-write adoption.
