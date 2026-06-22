# CaseProof External Exchange Terminal Draft Transition Scope Plan

Generated: 2026-06-21

Status: Docs/static terminal draft transition scope plan only. Confirm and cancel POST routes remain parser-only and receive no write-capable store. This plan adds no runtime route adoption, store method, migration, API client, UI, production flag enablement, terminal draft write, dispatch, lab exchange, status-event write, public link, attachment storage, AI/model call, or PHI behavior.

## Purpose

This plan defines the boundary for a later metadata-only terminal draft transition contract for existing prepared drafts. It answers only this planning question:

```text
If a later slice records staff confirmation or cancellation metadata for an existing prepared draft, what must be allowed, derived by the server, and still forbidden?
```

It is not permission to implement that transition. The current runtime boundary remains the Slice 135 create-draft prepared-row write proof plus the Slice 136 readback proof through the existing read-only GET draft route.

## Current Runtime Boundary

The current external-exchange runtime posture is:

- disabled external-exchange routes return `404` before auth and body parsing while `CASEPROOF_EXTERNAL_EXCHANGE_ENABLED=false`;
- the create-draft POST route is the only route that receives the write-capable draft store;
- only the create-draft POST route may call `createPreparedDraftIfAbsent` after sanitized prepared-draft preflight;
- the internal GET draft route remains read-only through `getPreparedDraftById(activeAccountScope.accountId, requestedDraftId)`;
- confirm and cancel POST routes remain parser-only and receive no write-capable store;
- confirm/cancel POST routes return only sanitized `policy` plus `requestBodySchema` metadata;
- terminal rows are not written by route code, store code, API clients, UI, jobs, scripts, or deployment hooks.

## Future Terminal Transition Scope

A later terminal transition, if separately implemented, must be a metadata-only transition for exactly one existing prepared draft row in `caseproof_external_exchange_drafts`.

The future transition may only:

- read an existing active prepared draft by `getPreparedDraftById(activeAccountScope.accountId, requestedDraftId)`;
- require server-derived active account scope from exactly one active non-deleted membership with operator-or-stricter role;
- verify the requested draft belongs to the active source account;
- verify `draft_state = prepared`, `confirmed_at = null`, `cancelled_at = null`, and `deleted_at = null`;
- transition `draft_state` from `prepared` to exactly one terminal state, either `confirmed` or `cancelled`;
- set only server timestamps such as `confirmed_at`, `cancelled_at`, and `updated_at`;
- store only a safe idempotency digest if a later separately scoped method needs one;
- return only minimized metadata that proves the transition result without echoing row payloads, account IDs, routing IDs, packet IDs, lab IDs, raw idempotency keys, idempotency digests, or PHI-shaped values.

The future transition must not call `createPreparedDraftIfAbsent`. It must use a separately named store method with explicit SQL columns, pure mapper reuse, and duplicate/ambiguous active membership and draft-match fail-closed behavior.

## Confirmation Scope

`caseproof.externalExchangeDraftConfirmation.v1` remains the only confirmation body class. It may contain only:

- `schemaVersion`: literal `caseproof.externalExchangeDraftConfirmation.v1`;
- `draftVersion`: bounded safe identifier;
- `idempotencyKey`: bounded safe identifier;
- `staffIntent`: literal `confirm_draft_only`;
- `acknowledgedControls`: a bounded array containing only `human_review_required`, `explicit_staff_confirmation_required`, `no_autosend`, `metadata_only_audit_required`, `send_dispatch_forbidden`, and `production_phi_entry_not_allowed`.

Confirmation is not dispatch. A future confirmation transition must not authorize send delivery, lab exchange, lab acceptance, status-event writes, missing-info sends, public-link issuance, attachment storage, AI runtime, production flag enablement, or PHI entry.

## Cancellation Scope

`caseproof.externalExchangeDraftCancellation.v1` remains the only cancellation body class. It may contain only:

- `schemaVersion`: literal `caseproof.externalExchangeDraftCancellation.v1`;
- `draftVersion`: bounded safe identifier;
- `idempotencyKey`: bounded safe identifier;
- `staffIntent`: literal `cancel_draft_only`;
- `cancellationReason`: one of `stale_review`, `wrong_lab`, `missing_required_info`, `staff_cancelled`, or `superseded_by_new_review`.

Cancellation is not lab acceptance, lab hold, missing-info send, status-event write, or audit persistence approval. A later runtime slice must keep cancellation metadata safe and non-PHI.

## Required Fail-Closed Rules

A later terminal transition must fail closed when:

- `CASEPROOF_EXTERNAL_EXCHANGE_ENABLED=false`, preserving disabled `404` before auth and body parsing;
- query metadata is present;
- the actor is unauthenticated, below operator role, missing active account scope, inactive, ambiguous, or cross-account;
- requested `draftId` is missing, malformed, unsupported, foreign, deleted, already terminal, or not found;
- `getPreparedDraftById(activeAccountScope.accountId, requestedDraftId)` returns no active prepared draft;
- the active prepared draft has `draft_state` other than `prepared`;
- `confirmed_at`, `cancelled_at`, or `deleted_at` is already populated;
- the request body is missing, malformed, oversized, unsupported, risky, or PHI-shaped;
- the body schema is not `caseproof.externalExchangeDraftConfirmation.v1` for confirm or `caseproof.externalExchangeDraftCancellation.v1` for cancel;
- body `draftVersion`, staff intent, acknowledged controls, cancellation reason, or idempotency posture disagrees with the allowed schema;
- raw idempotency keys, raw request bodies, notes, OCR text, patient identifiers, URLs, tokens, files, attachment names, AI prompt/response fields, delivery payloads, lab responses, public-link fields, or free-form PHI are present;
- a same-key retry cannot be proven identical from metadata-only facts;
- duplicate or ambiguous active prepared draft matches are possible.

Identical idempotent retries may return a documented no-op or existing terminal metadata result only if the later slice proves the same active account, draft ID, requested terminal state, draft version, body class, and safe digest match. Same-key requests with different terminal state or metadata must return a safe conflict without writing, dispatching, or updating status rows.

## Explicit Non-Scope

This terminal draft transition scope plan must not bundle dispatch, lab exchange, status writes, public links, attachments, AI, production flag enablement, broader POST route draft persistence, terminal draft writes, or PHI behavior.

This plan is not permission for confirm/cancel route writes, dispatch, exchange, accept, hold, send, notify, expose a public link, upload/store files, call AI, enable production flags, or process PHI.

It also does not approve:

- new routes beyond the existing draft manifest candidates;
- route SQL;
- exchange-store or status-event-store adoption;
- lab-acceptance or lab-hold persistence;
- missing-info sends;
- public/no-login link issuance;
- attachment upload, download, preview, or storage;
- API client methods;
- web UI or iOS UI;
- production migration execution;
- production flag enablement;
- production PHI entry.

## Required Later Proof

Before any terminal transition runtime implementation lands, a later slice must prove:

- confirm and cancel POST routes remain parser-only until that specific slice changes them;
- the future method is separate from `createPreparedDraftIfAbsent`;
- only the requested existing prepared draft is read before transition;
- the update statement uses explicit columns and affects exactly one active prepared row scoped by server-derived source account;
- duplicate, ambiguous, foreign, deleted, missing, or already terminal rows fail closed;
- raw idempotency keys and body payloads are never stored or echoed;
- terminal transition responses omit draft payloads, account IDs, routing IDs, packet IDs, lab IDs, idempotency digests, and PHI-shaped values;
- no dispatch, lab exchange, status-event write, lab acceptance, queue, delivery integration, public link, attachment storage, AI runtime, API client, UI, production flag enablement, or PHI behavior exists.

## Next Gate

The next implementation gate must be separately scoped after this terminal draft transition scope plan. A safe next slice could define a pure metadata-only terminal transition contract that is not route-consumed and still writes nothing.
