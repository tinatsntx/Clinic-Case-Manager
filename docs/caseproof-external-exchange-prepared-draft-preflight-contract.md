# CaseProof External Exchange Prepared Draft Preflight Contract

Generated: 2026-06-21

Status: Pure prepared-draft preflight/idempotency contract with route-level sanitized metadata adoption and narrow create-draft POST write proof. This contract defines the last deterministic decision before a prepared-draft row can be written, and the create-draft route may now consume it only after sanitized draft preparation to return `draftPreflight` flags and reason codes before the single sanitized `draftWrite` result. It does not confirm, cancel, dispatch, or exchange a draft.

## Purpose

Slice 118 can produce a synthetic metadata-only prepared-draft candidate. Slice 120 defined the future first-write boundary. This contract adds the missing idempotency decision in between those two points.

The preflight answers one narrow question:

```text
Given an eligible prepared-draft candidate and a server-side idempotency digest lookup summary, is this a new candidate, an idempotent retry, or a fail-closed conflict?
```

## Inputs

The evaluator accepts only already-derived metadata:

- active source account scope from backend auth and membership resolution;
- the pure prepared-draft candidate result from `evaluateCaseProofExternalExchangeDraftPreparationContract`;
- an idempotency digest lookup summary that distinguishes `no_active_match`, `one_active_match`, and `ambiguous_active_match`;
- at most one existing metadata-only prepared draft record when the lookup summary is `one_active_match`.

The lookup summary is intentional. A future runtime write path must not treat a collapsed `null` from a read helper as proof that no active digest row exists, because missing and ambiguous matches have different safety meanings.

## Outcomes

The contract returns:

- `eligible_new_prepared_draft_candidate` when the digest lookup has no active match and the candidate is eligible;
- `idempotent_existing_prepared_draft` when exactly one active prepared row has the same digest and stable metadata;
- `blocked` for mismatches, foreign rows, deleted rows, terminal rows, invalid lookup summaries, ambiguous active matches, or unsafe boundary fields;
- `disabled_not_available` when the preflight gate is disabled.

Idempotent comparison ignores newly generated candidate `draftId`, `createdAt`, and `updatedAt`, then returns the existing metadata-only prepared draft reference. It still compares source account, created-by account, target lab, lab-directory entry, linked CaseProof account, reviewed packet, routing decision and version, packet review version, action class, delivery channel, draft state, idempotency digest, synthetic marker, and terminal/deleted state.

An identical retry returns the existing metadata-only prepared draft; it does not generate a second active prepared draft.

## Route-Level Sanitized Proof

The external-exchange create-draft route may call this contract only after internal server facts are ready and the pure draft-preparation result is eligible. The route derives a read-side idempotency digest lookup through `findPreparedDraftByIdempotencyDigest` for the server-derived source account and server-derived digest, preserving ambiguous active matches as fail-closed lookup summaries. Missing lookup access, lookup failure, duplicate active matches, ambiguous active matches, mismatched metadata, deleted rows, terminal rows, foreign rows, and unsafe fields fail closed.

The route response is intentionally minimized. `draftPreflight` exposes only status, boolean guard flags, required controls, and reason codes. It omits `newDraftCandidate`, `existingPreparedDraft`, raw idempotency keys, account IDs, user IDs, request body identifiers, packet/routing/lab identifiers, persistence records, PHI-shaped fields, and operational delivery details. When this preflight allows a new or idempotent prepared draft, the create-draft POST route may call `createPreparedDraftIfAbsent` and return a separate sanitized `draftWrite` object that omits the draft payload.

## Runtime Non-Behavior

This contract keeps every operational switch false:

- `draftWritePersistenceAllowed: false`
- `sendDispatchAllowed: false`
- `labExchangeAllowed: false`
- `statusEventWriteAllowed: false`
- `labAcceptanceWriteAllowed: false`
- `writesAllowed: false`
- `routeEnablementAllowed: false`
- `featureFlagEnablementAllowed: false`
- `publicLinkAllowed: false`
- `attachmentStorageAllowed: false`
- `aiRuntimeAllowed: false`
- `productionPhiEntryAllowed: false`

It adds no app startup wiring beyond the existing draft store, service wiring, web API client, UI, production flag enablement, dispatch, lab exchange, status-event write, lab-acceptance write, public/no-login link, attachment storage, AI/model call, pilot start, or PHI behavior. The route-level adoption is metadata-only and sanitized; the create-draft POST route may call the Postgres create method only after this preflight allows the write, while confirm/cancel routes use only the separately scoped terminal transition write method after sanitized terminal-transition metadata.

## Future Write Gate Requirements

Any route that adopts prepared-draft writes must prove one of these concurrency strategies:

- a unique partial index for one active prepared draft per `(source_account_id, idempotency_key_digest)`; or
- a transaction/lock strategy that proves identical retries return the existing metadata-only draft and mismatches or multiple matches return a safe conflict.

The store-level `createPreparedDraftIfAbsent` method uses the transaction/lock strategy. The create-draft POST route write adoption now uses that method after sanitized preflight and proves fail-closed route behavior, idempotent retry behavior, and no PHI/production flag expansion.
