# CaseProof External Exchange Request Body Parser Readiness

Generated: 2026-06-21
Updated: 2026-06-21

Status: Parser readiness guard only. Slice 104 parser proof has now satisfied this readiness guard separately. This document does not approve draft persistence, dispatch, lab exchange, status-event writes, lab acceptance, API clients, UI, production flag enablement, public links, attachments, AI, writes, or PHI behavior.

## Purpose

Slice 101 defined the evidence required before any external exchange draft route could read a request body. Slice 104 implements that evidence as a narrow parser proof in `docs/caseproof-external-exchange-request-body-parser-proof.md`.

The readiness guard remains as the checklist that future parser or exchange slices must keep passing.

## Parser Readiness Conditions

Any parser or exchange expansion must keep proving all of these:

1. Disabled `404` still occurs before auth and before body parsing while `CASEPROOF_EXTERNAL_EXCHANGE_ENABLED=false`.
2. Parser adoption is limited to the three POST draft route candidates and their documented schema labels.
3. Query metadata still fails closed before account lookup and before any parser summary, even when a valid POST body is present.
4. A valid metadata-only body from the wrong documented body class still fails closed for that route.
5. `GET /v1/caseproof/external-exchange/drafts/:draftId` remains no-body; any body fails closed without returning a parser summary.
6. Server-derived actor, role, account scope, verified lab facts, packet-review facts, and routing facts remain authoritative.
7. Exactly one active, non-deleted account membership is still required before draft posture is evaluated.
8. Valid POST bodies still fail closed before parser proof when active account scope is missing, inactive, ambiguous, invalid, or below the operator role.
9. Client-provided account, actor, role, membership, lab, linked account, route-permission, patient, PHI, delivery, public-link, attachment, AI, dispatch, lab-acceptance, and status-write fields still fail closed.
10. Malformed JSON, oversized JSON, multipart, binary, attachment-shaped, public-link-shaped, AI-shaped, delivery-shaped, write-shaped, and PHI-shaped bodies fail closed.
11. Successful parser responses keep exact top-level metadata only: `{ policy, requestBodySchema, terminalTransitionReadiness, terminalTransition, terminalTransitionWrite }` for confirm/cancel POST routes and sanitized proof objects for the create-draft POST route through `draftWriteReadiness`, `draftPreparationHandoff`, `draftAssembly`, `draftServerFactsReadiness`, `draftServerFactSources`, `draftServerFactDerivation`, `draftServerFacts`, `draftPreparation`, `draftPreflight`, and `draftWrite`. The sanitized `requestBodySchema` object omits `schemaVersion`, and all proof objects omit body identifiers.
12. Unsupported external-exchange paths and unsupported methods return sanitized `404` with no policy/parser summary under both disabled and enabled flag states.
13. Runtime responses and errors do not echo schema versions, reviewed packet IDs, routing decision IDs, packet review versions, draft versions, idempotency keys, lab-directory entry IDs, query metadata, or raw body content.
14. All parser results keep route enablement, draft persistence, send dispatch, lab exchange, status-event writes, lab-acceptance writes, public links, attachment storage, AI runtime, production flag enablement, writes, and production PHI entry false unless a later tracked gate separately changes one of those scopes.
15. POST parser proof may call the draft store create method only from the create-draft POST route after sanitized prepared-draft preflight; `draftWriteReadiness` is route-level server-derived draft-write context/readiness only, `draftPreparationHandoff` is route-level draft-preparation handoff proof only, `draftPreparation` and `draftPreflight` are sanitized metadata-only proofs, `terminalTransitionReadiness` is route-level confirm/cancel prepared-draft-read readiness only, `terminalTransition` is sanitized pure terminal-evaluator metadata only, `terminalTransitionWrite` is sanitized terminal store metadata only, and the no-body internal GET draft route uses only the store read method. Confirm/cancel POST routes receive the terminal write store only for sanitized terminal transition writes, derive a safe idempotency digest without returning it, and call the pure terminal transition evaluator only to produce sanitized metadata before the store call. No exchange store, status-event store, lab-acceptance store, queue, delivery integration, API client, UI, production flag enablement, public/no-login link, upload/storage path, AI/model call, pilot start, broader terminal write behavior, or PHI behavior exists.

## Slice 104 Satisfaction

The parser proof is complete only for enabled synthetic POST bodies on the three draft candidates. It returns a sanitized parser summary after auth, role, query, exactly-one-active-membership, and route-policy checks. It does not echo schema versions, packet/review/routing/draft identifiers, idempotency-key values, lab-directory entry IDs, or raw body content.

Slice 108 adds explicit route coverage that valid POST bodies remain policy-only and return no parser summary when active account scope is missing, inactive, ambiguous, invalid, or below the operator role.

Slice 109 added explicit surface-minimization coverage before draft-write readiness. Slice 123 preserves exact minimized response shapes with create-draft readiness, and Slice 124 adds create-draft handoff metadata. Later terminal slices add confirm/cancel `terminalTransitionReadiness`, `terminalTransition`, and `terminalTransitionWrite` metadata while the create-draft POST route exposes only sanitized metadata proof objects through the later `draftWrite` result. Unsupported external-exchange paths and methods remain absent under both disabled and enabled flag states, and unknown-route `404` responses are sanitized so query metadata is not reflected.

Slice 111 adds explicit test-only route coverage that malformed, oversized, unsupported content-type, risky, and PHI-shaped POST bodies fail closed across all three enabled synthetic POST draft candidates, with no body echo, no lab-directory lookup, and no send or fetch behavior.

## Explicit Non-Enablement

This readiness guard is not a send, exchange, public-link, attachment, AI, production, pilot, or PHI approval. It adds no API client, UI, SQL migration, exchange table, status-event table, queue job, delivery integration, public/no-login link, upload/storage path, AI/model call, production flag enablement, or PHI behavior.
