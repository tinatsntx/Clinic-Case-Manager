# CaseProof External Exchange Draft Preparation Handoff Contract

Generated: 2026-06-21

Status: route-level draft-preparation handoff proof only. Valid create-draft parser-proof responses may now include a minimized `draftPreparationHandoff` object after the route has already derived the active account scope and validated the strict metadata-only draft request body. This does not call the pure preparation contract, does not call prepared-draft preflight, does not call `createPreparedDraftIfAbsent`, and creates no POST route draft persistence.

## Purpose

The pure draft preparation and preflight contracts need server-derived inputs that the route does not yet have in a safe, complete form. This contract records the narrow handoff boundary that exists now:

- route policy is allowed for `POST /v1/caseproof/external-exchange/drafts`;
- active account scope is server-derived from exactly one active membership with operator-or-stricter role;
- the request body schema result is the strict `caseproof.externalExchangeDraftRequest.v1` metadata-only draft request;
- the route still lacks an external exchange/send contract result, server draft context, a prepared-draft candidate, prepared-draft preflight, and permission to call the store write method.

## Runtime Boundary

`caseProofExternalExchangeDraftPreparationHandoffContract` is consumed only by `sync-backend/src/routes/caseProofExternalExchange.ts` for create-draft parser-proof metadata. Confirm and cancel parser-proof responses remain policy plus sanitized request-body schema only.

The result is metadata-only. It does not echo account IDs, user IDs, raw idempotency keys, packet IDs, routing IDs, lab-directory IDs, draft IDs, idempotency digests, request bodies, store rows, URLs, attachments, AI fields, or PHI-shaped content.

Every operational switch remains false:

- draft write persistence;
- draft persistence;
- send dispatch;
- lab exchange;
- status-event write;
- lab-acceptance write;
- route enablement;
- feature-flag enablement;
- public link;
- attachment storage;
- AI runtime;
- production PHI entry.

## Static Guard

`sync-backend/tests/platformCaseProofExternalExchangeDraftPreparationHandoffContract.test.ts` proves the pure contract accepts only route-policy, active-scope, request-body-schema, and strict draft-request inputs; blocks non-create routes, invalid or below-operator scopes, non-source account kinds, wrong body classes, top-level store/preflight/raw-payload fields, and PHI-shaped fields; and returns frozen metadata-only output.

`sync-backend/tests/caseproofExternalExchangeDraftPreparationHandoffBoundary.test.ts` proves the contract is consumed only by the external-exchange route, the pure preparation and preflight contracts are still not route-consumed, no POST route calls `createPreparedDraftIfAbsent`, and no SQL, delivery, public-link, attachment, AI, or PHI surface is added.
