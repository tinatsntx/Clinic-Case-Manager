# CaseProof External Exchange Draft Read Contract

Generated: 2026-06-21

## Scope

Metadata-only read response contract for the internal `GET /v1/caseproof/external-exchange/drafts/:draftId` response.

This slice wires only the internal GET route to the Postgres draft store read method. The store now has a separate prepared-draft create proof, but this read route does not call it. This contract does not create web or iOS UI, does not create POST route write paths, and does not enable production behavior.

## Response Contract

`evaluateCaseProofExternalExchangeDraftReadContract` accepts a server-derived active account scope, a requested draft ID, and a prepared draft persistence record that was already looked up by account-bound read-only code. The route handler calls the store read method as `getPreparedDraftById(activeAccountScope.accountId, requestedDraftId)` and then returns either:

- `metadata_only_draft` with a minimized draft DTO; or
- `disabled_not_available`, `blocked`, or `not_found_or_ambiguous`.

The minimized draft DTO contains only:

- `draftId`
- `actionClass`
- `deliveryChannel`
- `draftState`
- `synthetic`
- `createdAt`
- `updatedAt`

The DTO intentionally contains no source account IDs, created-by account IDs, target lab IDs, linked CaseProof account IDs, idempotency digests, routing IDs, packet IDs, raw payloads, public URLs, attachment fields, AI fields, or PHI.

## Fail-Closed Rules

- Disabled read responses return `404` before trusting scope or record data.
- Missing store dependencies fail closed as disabled read responses.
- Invalid request shape, invalid account scope, viewer-only role, and non-source account kinds are blocked.
- Missing, ambiguous, cross-account, mismatched, deleted, terminal, or invalid draft records collapse to a non-specific not-found response.
- The persistence record is not serialized directly.

## Non-Goals

The contract keeps every operational switch false:

- `draftWritePersistenceAllowed: false`
- `sendDispatchAllowed: false`
- `labExchangeAllowed: false`
- `statusEventWriteAllowed: false`
- `labAcceptanceWriteAllowed: false`
- `writesAllowed: false`
- `routeEnablementAllowed: false`
- `featureFlagEnablementAllowed: false`
- `publicLinkAllowed: false`
- `attachmentStorageAllowed: false`
- `aiRuntimeAllowed: false`
- `productionPhiEntryAllowed: false`

No POST route adoption beyond the existing parser proof, draft write persistence, send dispatch, lab exchange, status-event write, lab-acceptance write, public link, attachment storage, AI runtime, production flag enablement, or PHI behavior is approved by this contract.
