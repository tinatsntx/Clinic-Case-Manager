# CaseProof External Exchange Terminal Draft Transition Contract

Generated: 2026-06-21

Status: Pure metadata-only terminal draft transition contract. The contract is route-consumed only by the confirm/cancel parser-proof route and remains write-free. It adds no store method, SQL update, migration, API client, UI, dispatch, lab exchange, status-event write, lab acceptance, public link, attachment storage, AI/model call, production flag enablement, terminal draft write, broader POST route draft persistence, or PHI behavior.

## Purpose

`sync-backend/src/platform/caseProofExternalExchangeTerminalDraftTransitionContract.ts` defines the pure decision boundary for a future metadata-only staff confirmation or cancellation transition on an existing prepared draft.

The contract answers one question:

```text
Given trusted server-derived metadata, would this existing prepared draft be eligible for a future confirm/cancel terminal transition?
```

It does not perform the transition. It deliberately returns `terminalTransitionWriteAllowed: false`, `writesAllowed: false`, `sendDispatchAllowed: false`, `labExchangeAllowed: false`, `statusEventWriteAllowed: false`, `labAcceptanceWriteAllowed: false`, `publicLinkAllowed: false`, `attachmentStorageAllowed: false`, `aiRuntimeAllowed: false`, and `productionPhiEntryAllowed: false`.

## Inputs

The pure evaluator accepts only:

- `terminalTransitionGateEnabled`;
- server-derived `activeAccountScope`;
- `requestedDraftId`;
- `requestedTransition`, either `confirm` or `cancel`;
- sanitized `requestBodySchemaResult`;
- safe terminal request metadata with `idempotencyKeyDigest`, never a raw idempotency key;
- an already-loaded prepared draft record, expected to come from `getPreparedDraftById(activeAccountScope.accountId, requestedDraftId)`;
- server-provided transition timestamp.

The input rejects client-supplied account, actor, role, lab, linked-account, PHI, delivery, storage, public-link, attachment, AI, raw payload, raw idempotency key, status-write, send, accept, hold, email, SMS, phone, or model fields.

## Confirmation Candidate

A confirmation candidate must align with:

- `caseproof.externalExchangeDraftConfirmation.v1`;
- `metadata_only_staff_confirmation`;
- `confirm_draft_only`;
- the current prepared draft `updatedAt` as `draftVersion`;
- a safe `idempotencyKeyDigest`;
- all required acknowledged controls: `human_review_required`, `explicit_staff_confirmation_required`, `no_autosend`, `metadata_only_audit_required`, `send_dispatch_forbidden`, and `production_phi_entry_not_allowed`.

Confirmation is not dispatch. It does not authorize send delivery, lab exchange, lab acceptance, status-event writes, missing-info sends, public-link issuance, attachment storage, AI runtime, production flag enablement, or PHI entry.

## Cancellation Candidate

A cancellation candidate must align with:

- `caseproof.externalExchangeDraftCancellation.v1`;
- `metadata_only_cancellation`;
- `cancel_draft_only`;
- the current prepared draft `updatedAt` as `draftVersion`;
- a safe `idempotencyKeyDigest`;
- a bounded `cancellationReason`: `stale_review`, `wrong_lab`, `missing_required_info`, `staff_cancelled`, or `superseded_by_new_review`.

Cancellation is not lab acceptance, lab hold, missing-info send, status-event write, or audit persistence approval.

## Existing Draft Rules

The contract allows a metadata-only candidate only when the prepared draft is:

- present;
- loaded for the active source account;
- matched to the requested draft ID;
- not deleted;
- active;
- `draftState = prepared`;
- `confirmedAt = null`;
- `cancelledAt = null`.

Missing, ambiguous, foreign, deleted, terminal, mismatched, non-prepared, and stale-version rows fail closed.

## Runtime Boundary

The contract is exported from the platform barrel for discoverability and tests. It is route-consumed only by the confirm/cancel parser-proof route after a read-only prepared-draft lookup and route-derived safe idempotency digest.

confirm and cancel POST routes remain write-free parser-proof routes. They may expose separate metadata-only terminal transition readiness plus sanitized terminal transition metadata, but they receive no write-capable store and return no transition payload, draft row, account ID, lab ID, idempotency digest, raw idempotency key, or PHI-shaped value. No store method, SQL update, API client, UI, config, migration, dispatch, lab exchange, status-event write, public link, attachment storage, AI/model call, production flag enablement, broader POST route draft persistence, terminal draft write, or PHI behavior is approved by this contract.

## Verification

The focused guard set is:

```text
cd sync-backend
npm test -- tests/platformCaseProofExternalExchangeTerminalDraftTransitionContract.test.ts tests/caseproofExternalExchangeTerminalDraftTransitionContractBoundary.test.ts tests/caseproofExternalExchangeTerminalDraftTransitionScopePlanDocs.test.ts tests/caseproofRuntimeGateDocs.test.ts
```

The boundary test proves the contract has only the approved route consumer and runtime surfaces remain free of terminal write adoption.
