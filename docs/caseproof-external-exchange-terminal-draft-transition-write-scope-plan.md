# CaseProof External Exchange Terminal Draft Transition Write Scope Plan

Generated: 2026-06-22

Status: Terminal draft transition write-scope plan plus implementation proof. This adds only the approved confirm/cancel route adoption, terminal store method, and single account-scoped SQL update for synthetic metadata-only draft terminal transitions. It adds no migration, API client, UI, production flag enablement, dispatch, lab exchange, status-event write, public/no-login link, attachment storage, AI/model call, broader terminal behavior, or PHI behavior.

## Purpose

Slice 146 proved confirm/cancel parser-proof routes can read one existing prepared draft and call the pure terminal transition evaluator for sanitized metadata only.

This plan defines and now guards the narrow boundary for the terminal write method. It answers only this implementation question:

```text
When this slice persists a staff confirm/cancel transition, what is the narrowest safe write scope?
```

It is permission only for the implemented metadata-only terminal transition write described below.

## Current Runtime Boundary

The current runtime boundary remains:

- disabled external-exchange routes return `404` before auth and body parsing while `CASEPROOF_EXTERNAL_EXCHANGE_ENABLED=false`;
- create-draft is the only POST route that may call `createPreparedDraftIfAbsent`;
- confirm and cancel routes use the parser-proof handler with terminal draft store access only for sanitized terminal transition writes;
- confirm/cancel read prepared drafts only through `getPreparedDraftById(activeAccountScope.accountId, requestedDraftId)`;
- confirm/cancel call the pure terminal transition evaluator only for sanitized `terminalTransition` metadata before the terminal write;
- confirm/cancel may call `transitionPreparedDraftToTerminalState` only after an eligible sanitized terminal transition candidate;
- route responses omit transition payloads, draft rows, draft IDs, account IDs, lab IDs, idempotency digests, raw idempotency keys, raw bodies, and PHI-shaped values;
- the terminal store method is limited to `transitionPreparedDraftToTerminalState`;
- no service, API client, UI, job, script, migration, config, production gate, or deployment file updates `caseproof_external_exchange_drafts` into `confirmed` or `cancelled`.

## Implemented Write Scope

The terminal write is limited to one existing active prepared row in `caseproof_external_exchange_drafts`.

It may only:

- use the separately named method `transitionPreparedDraftToTerminalState`;
- scope the row by server-derived source account and requested draft ID;
- require exactly one active operator-or-stricter membership;
- require the row to be active, synthetic unless a later PHI posture changes it, and `draft_state = prepared`;
- require `confirmed_at = null`, `cancelled_at = null`, and `deleted_at = null`;
- write exactly one terminal state: `confirmed` or `cancelled`;
- set only `draft_state`, the matching server timestamp (`confirmed_at` or `cancelled_at`), and `updated_at`;
- derive idempotency comparison from a safe digest and never store or echo the raw idempotency key;
- return only minimized metadata: status, requested transition, safe reason codes, and booleans proving no dispatch or exchange occurred.

The method must not call `createPreparedDraftIfAbsent`, must not insert rows, and must not update any table other than `caseproof_external_exchange_drafts`.

## Required Fail-Closed Rules

A later terminal write must fail closed when:

- the external-exchange flag is disabled;
- auth, role, or active account scope is missing, inactive, duplicated, ambiguous, below operator, or cross-account;
- query metadata is present;
- the body is missing, malformed, oversized, unsupported, risky, wrong-class, or PHI-shaped;
- the body schema is not the confirm schema for confirm or the cancel schema for cancel;
- the requested draft is missing, foreign, deleted, already terminal, or not `prepared`;
- the draft version, requested transition, staff intent, acknowledged controls, cancellation reason, or idempotency posture disagrees with the pure evaluator result;
- duplicate or ambiguous active prepared draft matches are possible;
- a same-key retry cannot prove the same active account, draft ID, terminal state, draft version, body class, and safe digest;
- the candidate attempts to store raw request bodies, raw idempotency keys, transition payloads, notes, OCR text, patient identifiers, URLs, tokens, files, attachment names, AI prompt/response fields, delivery payloads, lab responses, public-link fields, or free-form PHI.

Same-key requests with different terminal state or metadata must return a safe conflict without writing, dispatching, or updating status rows.

## Explicit Non-Scope

This write-scope plan does not approve:

- terminal store methods beyond `transitionPreparedDraftToTerminalState`;
- terminal SQL updates beyond the single account-scoped `caseproof_external_exchange_drafts` update;
- route-level terminal writes beyond sanitized confirm/cancel terminal transition writes;
- dispatch;
- lab exchange;
- status-event writes;
- lab acceptance or hold;
- missing-info sends;
- public/no-login links;
- attachment upload, download, preview, or storage;
- AI/model calls;
- API client methods;
- web or iOS UI;
- production migration execution;
- production flag enablement;
- pilot start;
- broader POST route draft persistence;
- PHI behavior.

## Required Proof

The terminal write implementation must prove:

1. Confirm/cancel routes still return `404` before auth/body parsing when disabled.
2. Confirm/cancel routes fail before parser proof when query metadata or active-account ambiguity exists.
3. The store method is separate from `createPreparedDraftIfAbsent`.
4. The SQL uses explicit columns, scopes by source account and draft ID, requires active `prepared` state, and affects exactly one row.
5. Duplicate, ambiguous, foreign, deleted, missing, already terminal, or stale-version rows fail closed.
6. Raw idempotency keys and body payloads are neither stored nor echoed.
7. Terminal transition responses omit draft payloads, account IDs, routing IDs, packet IDs, lab IDs, idempotency digests, and PHI-shaped values.
8. No dispatch, lab exchange, status-event write, lab acceptance, queue, delivery integration, public link, attachment storage, AI runtime, API client, UI, production flag enablement, or PHI behavior exists.

## Static Guard

`sync-backend/tests/caseproofExternalExchangeTerminalDraftTransitionWriteScopePlanDocs.test.ts` proves this plan and owner-review checklist exist, records the narrow implemented write boundary, and scans runtime sources to prove terminal store methods and terminal SQL updates are limited to the confirm/cancel route and Postgres draft store.
