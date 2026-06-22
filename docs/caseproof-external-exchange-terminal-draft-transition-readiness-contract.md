# CaseProof External Exchange Terminal Draft Transition Readiness Contract

Generated: 2026-06-21

Status: Route-level metadata-only terminal transition readiness for the enabled synthetic confirm/cancel POST parser-proof responses. The prepared-draft read may be available only as a sanitized boolean, the terminal transition evaluator may be called only for sanitized metadata, and the terminal transition store write may run only through the separately sanitized `terminalTransitionWrite` metadata proof.

## Purpose

This contract is the bridge between the confirm/cancel route-local parser proof, the pure terminal transition evaluator, and the separately scoped terminal transition write proof.

It answers only this question:

```text
Has the confirm or cancel route reached the point where the next safe requirement is evaluating a prepared draft through the pure terminal transition contract?
```

The answer is metadata-only. It intentionally keeps readiness separate from the write proof: any existing prepared-draft read is reduced to `preparedDraftReadAvailable`, the pure terminal transition result is sanitized to omit its candidate payload, and the terminal transition store result is returned only as sanitized `terminalTransitionWrite` metadata.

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
- the route may call the terminal transition store only after the sanitized terminal transition candidate is eligible and may return only sanitized `terminalTransitionWrite` metadata;
- the raw body, raw idempotency key, idempotency digest, account IDs, user IDs, draft IDs, packet IDs, routing IDs, lab IDs, and PHI-shaped values are not echoed.

The create-draft POST route remains on the separate draft-preparation and prepared-row write ladder. The read-draft GET route remains read-only and no-body.

## Output Boundary

The readiness output may contain only status, requested transition, required role, `preparedDraftReadAvailable`, false operational switches, required controls, and reason codes. The adjacent sanitized terminal transition output may contain only status, requested transition, required role, contract-call/candidate booleans, false operational switches, required controls, and reason codes. The adjacent sanitized terminal transition write output may contain only status, requested transition, store-call booleans, `terminalTransitionWriteApplied`, false operational switches, required controls, and reason codes.

It must not contain:

- account IDs, user IDs, actor IDs, roles, membership IDs, or audit actor fields;
- draft IDs, prepared-draft rows, draft payloads, raw idempotency keys, or idempotency-key digests;
- reviewed packet IDs, routing decision IDs, lab IDs, lab-directory entry IDs, or linked CaseProof account IDs;
- raw request bodies, payloads, notes, OCR text, patient identifiers, URLs, tokens, files, attachment names, AI prompt/response fields, delivery payloads, lab responses, public-link fields, or free-form PHI.

Every operational switch remains false except metadata proof booleans such as `preparedDraftReadAvailable`, `terminalTransitionContractCallAllowed`, `terminalTransitionStoreCallAllowed`, and `terminalTransitionWriteApplied`: `terminalTransitionWriteAllowed`, `draftWritePersistenceAllowed`, `sendDispatchAllowed`, `labExchangeAllowed`, `statusEventWriteAllowed`, `labAcceptanceWriteAllowed`, `writesAllowed`, `routeEnablementAllowed`, `featureFlagEnablementAllowed`, `publicLinkAllowed`, `attachmentStorageAllowed`, `aiRuntimeAllowed`, and `productionPhiEntryAllowed`.

## Non-Approval

No dispatch, lab exchange, status-event write, public link, attachment, AI, production flag enablement, or PHI behavior is approved by this contract.

This contract does not approve a `confirmPreparedDraft` or `cancelPreparedDraft` store method, API client methods, UI, production flag enablement, broader POST draft persistence, pilot start, or PHI behavior. The only approved terminal write is the separate `transitionPreparedDraftToTerminalState` metadata-only store path guarded by the active account scope, prepared state, stale version, null terminal timestamps, non-deleted row, and synthetic-row predicates.
