# CaseProof External Exchange Draft Preparation Contract

Generated: 2026-06-21

## Scope

Pure prepared-draft candidate contract for the future external-exchange `POST /v1/caseproof/external-exchange/drafts` write path.

This contract answers only whether already server-derived, metadata-only facts are eligible to become a future prepared draft row. It does not create, insert, update, persist, confirm, cancel, dispatch, or exchange a draft. It is consumed only by the external-exchange create-draft parser-proof route for sanitized `draftPreparation` metadata; it is not consumed by app startup, Postgres stores, services, web code, iOS code, config, production gates, or deployment files.

## Inputs

`evaluateCaseProofExternalExchangeDraftPreparationContract` accepts only minimized and already-derived inputs:

- active account scope;
- the pure request-body schema result for a draft request body;
- the strict draft request metadata body;
- the pure external exchange/send non-dispatch contract result;
- server-derived draft context: draft ID, target lab-directory entry ID, linked CaseProof lab account ID when applicable, idempotency-key digest, synthetic marker, and timestamps.

The contract rejects PHI-shaped, delivery-shaped, public-link-shaped, attachment-shaped, AI-shaped, raw payload, token, prompt, provider payload, and write/dispatch fields. The raw `idempotencyKey` from the request body is never copied into the candidate; only a server-derived `idempotencyKeyDigest` is allowed.

## Candidate

When eligible, the contract returns `eligible_prepared_draft_candidate` with a frozen metadata-only candidate containing only:

- `draftId`
- `createdByAccountId`
- `sourceAccountId`
- `targetLabId`
- `targetLabDirectoryEntryId`
- `linkedCaseProofAccountId`
- `reviewedPacketId`
- `routingDecisionId`
- `routingDecisionVersion`
- `packetReviewVersion`
- `actionClass`
- `deliveryChannel`
- `draftState: prepared`
- `idempotencyKeyDigest`
- `synthetic: true`
- `createdAt`
- `updatedAt`
- `confirmedAt: null`
- `cancelledAt: null`
- `deletedAt: null`

It reuses the pure draft persistence mapper only to validate the future row-safe candidate shape. It deliberately uses the narrower draft-persistence action-class set, so `caseproof_status_event` and `caseproof_lab_accept_hold_response` remain blocked from draft preparation until a separate schema/runtime slice explicitly adds support.

## Fail-Closed Rules

- Disabled preparation returns `disabled_not_available` before trusting scope or body data.
- Invalid request shape, unsafe metadata keys, invalid account scope, below-operator role, and non-source account kinds are blocked.
- Confirmation, cancellation, and no-body schemas are not draft preparation.
- Non-eligible send-contract results are blocked.
- Action class, delivery channel, source account, target lab-directory entry, linked CaseProof account, idempotency digest, synthetic, draft ID, and timestamp mismatches fail closed.
- The candidate is synthetic only in this contract.

## Explicit Non-Enablement

The result keeps every operational switch false:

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

The route-adoption slice exposes only sanitized `draftPreparation` metadata and omits the prepared-draft candidate payload. It adds no POST draft persistence, no store method, no API client, no UI, no dispatch, no lab exchange, no status-event write, no lab-acceptance write, no public/no-login link, no upload/storage path, no AI/model call, no production flag enablement, no pilot start, and no PHI behavior.

## Verification

`sync-backend/tests/platformCaseProofExternalExchangeDraftPreparationContract.test.ts` proves the controlled enums, happy-path CaseProof/unmanaged/in-house candidates, frozen deterministic outputs, narrow action-class compatibility with the persistence row mapper, fail-closed scope/body/send/context behavior, digest handling, and unsafe-field rejection.

`sync-backend/tests/caseproofExternalExchangeDraftPreparationContractBoundary.test.ts` proves the contract is consumed only by the external-exchange route and not by app startup, stores, services, web runtime, iOS runtime, config, production gates, deployment files, or migrations, and that it contains no route, SQL, delivery, public-link, attachment, AI, or PHI behavior.
