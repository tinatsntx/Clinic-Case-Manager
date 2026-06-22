# CaseProof External Exchange Terminal Draft Transition Scope Owner Review

Generated: 2026-06-21

Status: Review checklist for the docs/static terminal draft transition scope plan. Standing move-forward approval keeps the engineering loop moving; this document is not an idle owner-wait gate. It records the approval phrase for a later, separately scoped pure contract and does not approve route adoption, store writes, dispatch, lab exchange, status-event writes, lab acceptance, public links, attachments, AI, production flag enablement, or PHI behavior.

## Reviewed Scope

This package defines planning boundaries for future metadata-only staff terminal intent on an existing prepared draft:

- confirmation intent for `caseproof.externalExchangeDraftConfirmation.v1`;
- cancellation intent for `caseproof.externalExchangeDraftCancellation.v1`;
- exactly one active server-derived account scope and operator-or-stricter actor role;
- an existing active prepared draft loaded by `getPreparedDraftById(activeAccountScope.accountId, requestedDraftId)`;
- a later transition from `draft_state = prepared` to exactly one terminal state, `confirmed` or `cancelled`;
- server timestamps only, with no draft payloads, delivery payloads, lab responses, public-link fields, attachments, AI payloads, or PHI.

The current implementation remains no-write for confirm/cancel POST routes. Confirm and cancel POST routes remain parser-only and receive no write-capable store.

## Approval Phrase For Later Pure Contract

Approved: implement the metadata-only CaseProof external-exchange terminal draft transition contract.

That phrase would approve only a pure, unwired contract unless a later work order explicitly scopes route/store adoption. It is not permission for confirm/cancel route writes, dispatch, exchange, accept, hold, send, notify, expose a public link, upload/store files, call AI, enable production flags, or process PHI.

## Checklist

- Confirm the terminal draft transition scope plan is docs/static only.
- Confirm confirm/cancel POST routes remain parser-only and receive no write-capable store.
- Confirm only the create-draft POST route calls `createPreparedDraftIfAbsent` after sanitized prepared-draft preflight.
- Confirm the future transition target is an existing prepared draft, not draft creation.
- Confirm a later transition must read by `getPreparedDraftById(activeAccountScope.accountId, requestedDraftId)`.
- Confirm a later transition must fail closed for missing, foreign, deleted, already terminal, ambiguous, or non-prepared draft rows.
- Confirm confirmation uses `caseproof.externalExchangeDraftConfirmation.v1`, `confirm_draft_only`, and acknowledged controls including `send_dispatch_forbidden` and `production_phi_entry_not_allowed`.
- Confirm cancellation uses `caseproof.externalExchangeDraftCancellation.v1`, `cancel_draft_only`, and the bounded `cancellationReason` enum.
- Confirm raw idempotency keys, free-form comments, patient identifiers, OCR text, notes, delivery payloads, lab responses, public-link fields, attachment names, AI prompt/response fields, and PHI are forbidden.
- Confirm a later implementation must use a separate store method, explicit SQL columns, pure mapper reuse, and one-row account-scoped update proof.
- Confirm the next implementation gate must be separately scoped and must not bundle dispatch, lab exchange, status writes, public links, attachments, AI, production flag enablement, broader POST route draft persistence, terminal draft writes, or PHI behavior.

## Non-Approval

This review does not approve:

- confirm/cancel route writes;
- terminal draft writes;
- broader POST draft write persistence;
- dispatch;
- exchange persistence;
- status-event persistence;
- lab acceptance or hold;
- missing-info sends;
- queue jobs;
- API client methods;
- web UI;
- iOS runtime behavior;
- auth integration changes;
- email, SMS, portal, webhook, or EDI sends;
- public/no-login links;
- upload, download, preview, or storage;
- AI/model calls;
- production migration execution;
- production flag enablement;
- owner-approved true window;
- pilot start;
- PHI behavior.
