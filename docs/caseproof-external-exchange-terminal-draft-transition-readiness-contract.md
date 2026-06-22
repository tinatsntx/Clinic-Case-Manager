# CaseProof External Exchange Terminal Draft Transition Readiness Contract

Generated: 2026-06-21

Status: Route-level metadata-only terminal transition readiness for the enabled synthetic confirm/cancel POST parser-proof responses. The prepared-draft read may be available only as a sanitized boolean, the terminal transition evaluator may be called only for sanitized metadata, and the terminal transition store write remains unavailable.

## Purpose

This contract is the bridge between the existing confirm/cancel route-local parser proof and a later separately scoped terminal transition evaluation slice.

It answers only this question:

```text
Has the confirm or cancel route reached the point where the next safe requirement is evaluating a prepared draft through the pure terminal transition contract?
```

The answer is metadata-only. It intentionally says the route is still not ready to transition a draft because any existing prepared-draft read is reduced to `preparedDraftReadAvailable`, the pure terminal transition result is sanitized to omit its candidate payload, and no terminal transition store method exists.

## Allowed Runtime Use

The only approved runtime consumer is `sync-backend/src/routes/caseProofExternalExchange.ts`, and only for enabled synthetic parser-proof responses from:

- `POST /v1/caseproof/external-exchange/drafts/:draftId/confirm`
- `POST /v1/caseproof/external-exchange/drafts/:draftId/cancel`

The response may include `terminalTransitionReadiness` only when:

- route policy is allowed for `confirm_draft` or `cancel_draft`;
- method is `POST`;
- body class matches the route (`metadata_only_staff_confirmation` or `metadata_only_cancellation`);
- the sanitized request-body schema result is allowed;
- the route reads the existing prepared draft only through `getPreparedDraftById(activeAccountScope.accountId, requestedDraftId)` and reduces that result to `preparedDraftReadAvailable`;
- the route derives a safe `idempotencyKeyDigest` from the raw idempotency key before calling the pure terminal transition evaluator;
- the route returns any terminal transition result only as sanitized `terminalTransition` metadata without the transition candidate payload;
- the raw body, raw idempotency key, idempotency digest, account IDs, user IDs, draft IDs, packet IDs, routing IDs, lab IDs, and PHI-shaped values are not echoed.

The create-draft POST route remains on the separate draft-preparation and prepared-row write ladder. The read-draft GET route remains read-only and no-body.

## Output Boundary

The readiness output may contain only status, requested transition, required role, `preparedDraftReadAvailable`, false operational switches, required controls, and reason codes. The adjacent sanitized terminal transition output may contain only status, requested transition, required role, contract-call/candidate booleans, false operational switches, required controls, and reason codes.

It must not contain:

- account IDs, user IDs, actor IDs, roles, membership IDs, or audit actor fields;
- draft IDs, prepared-draft rows, draft payloads, raw idempotency keys, or idempotency-key digests;
- reviewed packet IDs, routing decision IDs, lab IDs, lab-directory entry IDs, or linked CaseProof account IDs;
- raw request bodies, payloads, notes, OCR text, patient identifiers, URLs, tokens, files, attachment names, AI prompt/response fields, delivery payloads, lab responses, public-link fields, or free-form PHI.

Every operational switch remains false except the read-only metadata boolean `preparedDraftReadAvailable`: `terminalTransitionContractCallAllowed`, `terminalTransitionStoreCallAllowed`, `terminalTransitionWriteAllowed`, `draftWritePersistenceAllowed`, `sendDispatchAllowed`, `labExchangeAllowed`, `statusEventWriteAllowed`, `labAcceptanceWriteAllowed`, `writesAllowed`, `routeEnablementAllowed`, `featureFlagEnablementAllowed`, `publicLinkAllowed`, `attachmentStorageAllowed`, `aiRuntimeAllowed`, and `productionPhiEntryAllowed`.

## Non-Approval

No terminal draft transition write is approved by this contract. No dispatch, lab exchange, status-event write, public link, attachment, AI, production flag enablement, or PHI behavior is approved by this contract.

This contract does not approve a `confirmPreparedDraft`, `cancelPreparedDraft`, or `transitionPreparedDraft` store method, SQL updates to terminal draft fields, API client methods, UI, production flag enablement, broader POST draft persistence, pilot start, or PHI behavior.
