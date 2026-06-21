# CaseProof External Exchange Draft Write Readiness Contract

Generated: 2026-06-21

Status: Pure route-level draft-write readiness contract. The enabled create-draft POST route may return metadata-only readiness after route policy and request-body schema proof, but this contract does not prepare a draft candidate, run preflight, call `createPreparedDraftIfAbsent`, persist a draft, dispatch a send, exchange with a lab, create status events, issue public links, store attachments, call AI, enable production flags, or create PHI behavior.

## Purpose

This contract is the bridge between the existing route-local parser proof and a later server-derived draft-write context slice.

It answers only this question:

```text
Has the route reached the point where the next safe requirement is server-derived draft context?
```

The answer is metadata-only. It intentionally says the route is still not ready to write because packet-review facts, routing facts, verified-lab facts, server draft ID, idempotency-key digest, preparation candidate, and prepared-draft preflight are not route-derived yet.

## Allowed Runtime Use

The only approved runtime consumer is `sync-backend/src/routes/caseProofExternalExchange.ts`, and only for the enabled synthetic `POST /v1/caseproof/external-exchange/drafts` parser-proof response.

The response may include `draftWriteReadiness` only when:

- route policy is allowed for `create_draft`;
- method is `POST`;
- body class is `metadata_only_draft_request`;
- the sanitized request-body schema result is allowed;
- the raw body is not echoed.

Confirm and cancel POST routes remain parser-proof only. The read-draft GET route remains read-only and no-body.

## Output Boundary

The readiness output may contain only status, required role, false operational switches, required controls, and reason codes.

It must not contain:

- account IDs, user IDs, actor IDs, roles, membership IDs, or audit actor fields;
- raw idempotency keys or idempotency-key digests;
- reviewed packet IDs, routing decision IDs, lab IDs, lab-directory entry IDs, or linked CaseProof account IDs;
- raw request bodies, payloads, notes, OCR text, patient identifiers, URLs, tokens, files, attachment names, AI prompt/response fields, delivery payloads, lab responses, public-link fields, or free-form PHI.

Every operational switch remains false: `draftWritePersistenceAllowed`, `draftPersistenceAllowed`, `sendDispatchAllowed`, `labExchangeAllowed`, `statusEventWriteAllowed`, `labAcceptanceWriteAllowed`, `writesAllowed`, `routeEnablementAllowed`, `featureFlagEnablementAllowed`, `publicLinkAllowed`, `attachmentStorageAllowed`, `aiRuntimeAllowed`, and `productionPhiEntryAllowed`.

## Non-Approval

This contract does not approve POST route draft persistence. It does not approve route adoption of the pure preparation contract, prepared-draft preflight, store writes, dispatch, lab exchange, status-event writes, lab acceptance, API client methods, UI, production flag enablement, public/no-login links, attachments, AI/model calls, pilot start, or PHI behavior.
