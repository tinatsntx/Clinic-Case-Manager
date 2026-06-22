# CaseProof External Exchange Terminal Draft Transition Write Scope Owner Review

Generated: 2026-06-22

Status: Review checklist for terminal draft transition write-scope implementation. Standing move-forward approval keeps the loop moving; this document is not an idle owner-wait gate. It approves only `transitionPreparedDraftToTerminalState`, the matching confirm/cancel route call after sanitized terminal metadata, and the single account-scoped synthetic terminal SQL update. It does not approve dispatch, lab exchange, status-event writes, UI, production flag enablement, or PHI behavior.

## Reviewed Scope

This package defines only the implemented boundary for a confirm/cancel terminal write:

- transition one existing active prepared draft to `confirmed` or `cancelled`;
- scope the row by server-derived source account and requested draft ID;
- update only `draft_state`, the matching server timestamp, and `updated_at`;
- return only minimized metadata;
- keep dispatch, lab exchange, status writes, public links, attachments, AI, production flags, and PHI out of scope.

## Checklist

- Confirm this slice adds only the approved route/store terminal transition write proof.
- Confirm `transitionPreparedDraftToTerminalState` is the only terminal store method.
- Confirm the only `UPDATE caseproof_external_exchange_drafts` runtime SQL is the account-scoped terminal transition update.
- Confirm confirm/cancel routes receive the terminal store only for sanitized terminal transition writes.
- Confirm `createPreparedDraftIfAbsent` remains create-draft-only and is not reused for terminal transitions.
- Confirm the future write must scope by active source account, requested draft ID, active prepared state, and exact terminal transition.
- Confirm duplicate, ambiguous, foreign, deleted, stale, already-terminal, and cross-account drafts fail closed.
- Confirm raw idempotency keys, raw bodies, transition payloads, notes, OCR text, patient identifiers, URLs, tokens, files, attachment names, AI fields, delivery payloads, lab responses, public-link fields, and free-form PHI are forbidden.
- Confirm terminal confirmation is not send dispatch.
- Confirm terminal cancellation is not lab acceptance, lab hold, status-event write, missing-info send, or audit-payload approval.

## Non-Approval

This review does not approve:

- terminal store methods beyond `transitionPreparedDraftToTerminalState`;
- terminal SQL updates beyond the single account-scoped terminal transition update;
- route-level terminal writes beyond sanitized confirm/cancel terminal transition writes;
- broader POST route draft persistence;
- send dispatch;
- lab exchange;
- status-event writes;
- lab acceptance or hold;
- queue jobs;
- API client methods;
- web or iOS UI;
- iOS runtime behavior;
- auth integration changes;
- email, SMS, portal, webhook, or EDI sends;
- public/no-login links;
- attachment upload, download, preview, or storage;
- AI/model calls;
- production migration execution;
- production flag enablement;
- owner-approved true window;
- pilot start;
- PHI behavior.
