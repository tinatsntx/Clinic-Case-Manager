# CaseProof External Exchange Request Body Parser Proof

Generated: 2026-06-21

Status: Parser proof only plus create-draft and terminal-transition readiness metadata. Slice 104 implements a single route-local parser proof for the three enabled synthetic POST draft candidates, Slice 123 adds minimized `draftWriteReadiness`, Slice 124 adds minimized `draftPreparationHandoff`, later slices add minimized draft assembly, server facts, sanitized draft preparation, sanitized prepared-draft preflight metadata, and one sanitized `draftWrite` result to that same create-draft POST response, and Slice 143 adds minimized `terminalTransitionReadiness` to confirm/cancel parser-proof responses. It does not implement dispatch, lab exchange, status-event writes, lab acceptance, API clients, UI, production flag enablement, public links, attachments, AI, broad writes, terminal draft transition writes, or PHI behavior.

## Purpose

This slice satisfies the earlier parser-readiness guard without turning external exchange into an operational send or exchange feature.

The external exchange route may evaluate valid metadata-only request bodies only after the existing enabled synthetic route gate has already accepted the request. In this proof, valid contract-shaped POST bodies are parsed only after auth, operator-or-stricter role, no query metadata, exactly one active membership, and an allowed route policy.

## Parser Boundary

The parser proof is intentionally route-local:

- Disabled `404` still occurs before auth and before body parsing while `CASEPROOF_EXTERNAL_EXCHANGE_ENABLED=false`.
- Parser adoption is limited to the three POST draft route candidates and their documented schema labels.
- Query metadata still fails closed before account lookup and before any parser summary, even when a valid POST body is present.
- A valid metadata-only body from the wrong documented body class still fails closed for that route.
- `GET /v1/caseproof/external-exchange/drafts/:draftId` remains no-body; any body fails closed without returning a parser summary.
- Server-derived actor, role, account scope, verified lab facts, packet-review facts, and routing facts remain authoritative.
- Exactly one active, non-deleted account membership is still required before draft posture is evaluated.
- Valid POST bodies still fail closed before parser proof when active account scope is missing, inactive, ambiguous, invalid, or below the operator role.
- Client-provided account, actor, role, membership, lab, linked account, route-permission, patient, PHI, delivery, public-link, attachment, AI, dispatch, lab-acceptance, and status-write fields still fail closed.
- Malformed JSON, oversized JSON, multipart, binary, attachment-shaped, public-link-shaped, AI-shaped, delivery-shaped, write-shaped, and PHI-shaped bodies fail closed.
- Successful parser responses expose only exact top-level metadata: `{ policy, requestBodySchema, terminalTransitionReadiness, terminalTransition, terminalTransitionWrite }` for confirm/cancel POST routes and minimized create-draft metadata including `draftWriteReadiness`, `draftPreparationHandoff`, `draftAssembly`, `draftServerFactsReadiness`, `draftServerFactSources`, `draftServerFactDerivation`, `draftServerFacts`, `draftPreparation`, `draftPreflight`, and `draftWrite` for the create-draft POST route. The sanitized objects omit body identifiers, raw source payloads, prepared-draft candidate payloads, existing draft payloads, terminal transition payloads, idempotency digests, draft payloads, and raw idempotency keys.
- Unsupported external-exchange paths and unsupported methods return sanitized `404` with no policy/parser summary under both disabled and enabled flag states.
- Runtime responses and errors do not echo schema versions, reviewed packet IDs, routing decision IDs, packet review versions, draft versions, idempotency keys, lab-directory entry IDs, query metadata, or raw body content.
- All parser results keep route enablement, draft persistence, send dispatch, lab exchange, status-event writes, lab-acceptance writes, public links, attachment storage, AI runtime, production flag enablement, writes, and production PHI entry false.
- POST parser proof may call the draft store create method only from the create-draft POST route after sanitized prepared-draft preflight; `draftWriteReadiness` is route-level server-derived draft-write context/readiness only, `draftPreparationHandoff` is route-level draft-preparation handoff proof only, `draftPreparation` and `draftPreflight` are sanitized metadata-only proofs, `terminalTransitionReadiness` is route-level confirm/cancel prepared-draft-read readiness only, `terminalTransition` is sanitized pure terminal-evaluator metadata only, `terminalTransitionWrite` is sanitized terminal store metadata only, and the no-body internal GET draft route uses only the store read method. Confirm/cancel POST routes receive the terminal write store only for sanitized terminal transition writes, derive a safe idempotency digest without returning it, and call the pure terminal transition evaluator only to produce sanitized metadata before the store call. No exchange store, status-event store, lab-acceptance store, queue, delivery integration, API client, UI, production flag enablement, public/no-login link, upload/storage path, AI/model call, pilot start, broader terminal write behavior, or PHI behavior exists.

## Runtime Shape

The implementation keeps the disabled and authorization work in the existing `onRequest` route gate. For enabled synthetic POST requests only, that gate stores the already-approved route policy in a route-local request map and lets Fastify parse the body before the route-local proof handler evaluates the pure request-body schema contract.

The response is a sanitized parser summary:

- route policy metadata from the existing route-policy proof;
- schema status and expected body class;
- whether the strict metadata-only request-body schema was allowed;
- false operational switches for draft persistence, dispatch, lab exchange, status writes, lab acceptance, public links, attachments, AI, writes, production flag enablement, and production PHI entry;
- safe reason codes and required controls.

The sanitized parser summary intentionally omits `schemaVersion`, packet/review/routing/draft identifiers, idempotency-key values, lab-directory entry IDs, and raw body content.

Slice 108 proves the parser summary is not returned when valid POST bodies reach the enabled route before a valid active account scope. Missing, inactive, ambiguous, invalid, or below-operator memberships return policy-only `403` responses with no `requestBodySchema`, no body identifier echo, no lab-directory lookup, and no fetch/send behavior.

Slice 109 proved the successful parser response shape was exact and minimized before draft-write readiness. Later slices preserve exact minimized response shapes with create-draft readiness, handoff, assembly, server-facts, sanitized draft-preparation, sanitized prepared-draft preflight metadata, sanitized `draftWrite` metadata, and confirm/cancel `terminalTransitionReadiness`, `terminalTransition`, and `terminalTransitionWrite` metadata. Confirm/cancel POST routes return only `policy`, `requestBodySchema`, `terminalTransitionReadiness`, `terminalTransition`, and `terminalTransitionWrite`, while the create-draft POST route returns only the approved minimized metadata objects. `policy` exposes only the route-policy contract fields, `requestBodySchema` exposes only the sanitized schema status, body class, false operational switches, required controls, and reason codes, and all metadata objects expose only guard flags and reason/control metadata without send, exchange, status-event, lab-acceptance, public-link, attachment, AI, production flag, broader terminal write behavior, or PHI behavior. Unsupported external-exchange paths and methods remain absent under both flag states, and the app-level unknown-route handler returns sanitized `404` without reflecting query metadata.

Slice 111 proves malformed, oversized, unsupported content-type, risky, and PHI-shaped POST bodies fail closed across all three enabled synthetic POST draft candidates, with no body echo, no lab-directory lookup, and no send or fetch behavior.

## Explicit Non-Enablement

This parser proof adds no new route, route consumer, API client, web UI, iOS runtime behavior, account switching, auth integration change, migration, draft table, exchange table, status-event table, queue job, write/upsert/seed/audit row, delivery integration, email/SMS/portal/webhook/EDI send, lab acceptance or hold write, missing-info send, retry behavior, public/no-login link, upload/storage path, AI/model call, production flag enablement, owner-approved true window, pilot start, or PHI behavior.
