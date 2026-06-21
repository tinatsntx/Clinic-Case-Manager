# CaseProof External Exchange Request Body Parser Readiness

Generated: 2026-06-21

Status: Parser readiness guard only. This document does not approve or implement request-body parsing, route parser hooks, draft persistence, dispatch, lab exchange, status-event writes, lab acceptance, API clients, UI, production flag enablement, public links, attachments, AI, writes, or PHI behavior.

## Purpose

The current external exchange draft routes intentionally do not parse request bodies. Slice 99 proved runtime non-adoption: valid contract-shaped draft request, confirmation, and cancellation bodies are still rejected before account lookup and without echoing body identifiers.

This readiness guard defines the minimum evidence a later parser slice must preserve before any route may adopt the pure request-body schema contract. Until that separate slice lands, the runtime route must keep treating POST bodies as a disallowed body-present signal.

## Current Non-Parser Boundary

Current runtime behavior remains:

- disabled routes return `404 not_found` before auth and body parsing while `CASEPROOF_EXTERNAL_EXCHANGE_ENABLED=false`;
- synthetically enabled POST bodies return generic `400 invalid_request` before account lookup;
- valid contract-shaped POST bodies are not parsed, not evaluated, and not echoed;
- the route does not import `caseProofExternalExchangeRequestBodyContract`;
- the route does not call `evaluateCaseProofExternalExchangeRequestBodySchema`;
- the route does not read `request.body`;
- the route does not define body schemas;
- the route does not add `preValidation`, `preHandler`, content-type parsers, or `JSON.parse`.

## Parser Readiness Conditions

A later parser slice must prove all of these before it may read a request body:

1. Disabled `404` still occurs before auth and before body parsing while `CASEPROOF_EXTERNAL_EXCHANGE_ENABLED=false`.
2. Parser adoption is limited to the three POST draft route candidates and their documented schema labels.
3. `GET /v1/caseproof/external-exchange/drafts/:draftId` remains no-body; any body fails closed.
4. Server-derived actor, role, account scope, verified lab facts, packet-review facts, and routing facts remain authoritative.
5. Exactly one active, non-deleted account membership is still required before draft posture is evaluated.
6. Client-provided account, actor, role, membership, lab, linked account, route-permission, patient, PHI, delivery, public-link, attachment, AI, dispatch, lab-acceptance, and status-write fields still fail closed.
7. Malformed JSON, oversized JSON, multipart, binary, attachment-shaped, public-link-shaped, AI-shaped, delivery-shaped, write-shaped, and PHI-shaped bodies fail closed.
8. Runtime responses and errors do not echo schema versions, reviewed packet IDs, routing decision IDs, packet review versions, draft versions, idempotency keys, lab-directory entry IDs, or raw body content.
9. All parser results keep route enablement, draft persistence, send dispatch, lab exchange, status-event writes, lab-acceptance writes, public links, attachment storage, AI runtime, production flag enablement, writes, and production PHI entry false unless a later tracked gate separately changes one of those scopes.
10. No draft store, exchange store, status-event store, lab-acceptance store, queue, delivery integration, API client, UI, production flag enablement, public/no-login link, upload/storage path, AI/model call, pilot start, or PHI behavior exists in the same parser slice.

## Required Tests For A Later Parser Slice

A later parser slice must include:

- disabled-route tests using valid contract-shaped, malformed, oversized, multipart, binary, and risky bodies;
- synthetically enabled parser tests for only the three POST schema labels;
- fail-closed tests for recursive boundary-field pollution;
- no-echo tests for body identifiers and raw body content;
- account-scope tests proving exactly one active membership remains required;
- static route-shape tests covering parser hooks and forbidding draft persistence, dispatch, public-link, attachment, AI, write, and PHI runtime tokens;
- production preflight and PHI gate checks proving `CASEPROOF_EXTERNAL_EXCHANGE_ENABLED` remains required-false.

## Explicit Non-Enablement

This readiness guard is not a parser implementation. It adds no backend runtime behavior, no new route, no route consumer, no API client, no web or iOS UI, no account switching, no auth integration change, no SQL migration, no draft table, no exchange table, no status-event table, no queue job, no write/upsert/seed/audit row, no delivery integration, no public/no-login link, no file storage, no AI/model call, no production flag enablement, no pilot start, and no PHI behavior.
