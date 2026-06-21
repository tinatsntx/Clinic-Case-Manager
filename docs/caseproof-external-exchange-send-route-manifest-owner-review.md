# CaseProof External Exchange And Send Route Manifest Owner Review

Generated: 2026-06-20

Status: Historical review checklist only for docs/static route-manifest planning. Standing implementation approval keeps the engineering loop moving, but this checklist itself did not approve route implementation, body parsing, API clients, UI, writes, external exchange, sends, lab acceptance, status events, public links, attachments, AI, production flags, pilot start, or PHI behavior.

## Reviewed Planning Scope

This package records only future route candidates for external exchange/send draft preparation:

```http
POST /v1/caseproof/external-exchange/drafts
GET /v1/caseproof/external-exchange/drafts/:draftId
POST /v1/caseproof/external-exchange/drafts/:draftId/confirm
POST /v1/caseproof/external-exchange/drafts/:draftId/cancel
```

No route was registered by this docs/static slice. Later disabled-route and parser-proof slices registered only these draft candidates while preserving disabled-before-auth/body and no-send/no-write guardrails; no route consumer, web API client, UI, store, migration, queue, delivery adapter, or production flag change was approved by this checklist.

The planned route behavior is disabled-first: while `CASEPROOF_EXTERNAL_EXCHANGE_ENABLED=false`, every future candidate must be absent or return `404` before auth and before body parsing, including malformed JSON, oversized JSON, multipart, binary, attachment-shaped, AI-shaped, public-link-shaped, and raw delivery payload requests.

## Required Boundary Checklist

- [x] Confirm this is docs/static route-manifest planning only?
- [x] Confirm no backend route file or route registration is added?
- [x] Confirm no web API client method or UI is added?
- [x] Confirm no exchange, send, status-event, lab acceptance, missing-info send, retry, or delivery integration is added?
- [x] Confirm future disabled behavior must be route absent or `404` before auth and before body parsing?
- [x] Confirm malformed, oversized, multipart, attachment-shaped, AI-shaped, public-link-shaped, and raw delivery payload requests must not parse while disabled?
- [x] Confirm account scope must be server-derived and client account/user/role/lab boundary fields must fail closed?
- [x] Confirm duplicate or ambiguous active memberships fail closed?
- [x] Confirm future route roles are `operator` or stricter?
- [x] Confirm the future `confirm` candidate is not a send or dispatch route?
- [x] Confirm public-link, attachment/photo, AI runtime, lab acceptance, status-event write, delivery integration, and production PHI gates remain separate?
- [x] Confirm no production flag enablement or owner-approved true window is created?
- [x] Confirm no PHI, OCR, notes, image/file bytes, attachment names, payloads, credentialed URLs, public URLs, tokens, prompts, model responses, raw lab responses, or free text may appear in disabled outputs or future minimized responses?

## Non-Approval Boundaries

This review checklist does not approve:

- implementing the planned routes;
- enabling `CASEPROOF_EXTERNAL_EXCHANGE_ENABLED`;
- creating route tests that exercise enabled behavior;
- persisting drafts or delivery state;
- writing audit rows;
- sending email, SMS, portal, webhook, or EDI messages;
- exchanging cases with CaseProof labs;
- accepting or holding cases for labs;
- writing status events;
- sending missing-info requests;
- issuing public/no-login links;
- accepting uploads or storing attachments/photos;
- calling AI/model services;
- using production PHI;
- starting a pilot.

## Standing Approval Handling

Tina has given standing approval to keep implementing small verified slices, including runtime-adjacent behavior. That standing approval is enough for this docs/static route-manifest slice and should not create an idle owner wait.

The standing implementation approval keeps the engineering loop moving for route-manifest planning only; it is not route implementation approval or send approval.

The standing approval is not treated as evidence that real sends, exchange, production PHI, or production flag enablement are operationally ready. If a later slice lacks implementation facts, it should choose the next narrow verifiable contract or disabled proof rather than wait.
