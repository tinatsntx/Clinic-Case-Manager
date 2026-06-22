# CaseProof External Exchange Request Body Schema Plan

Generated: 2026-06-21

Status: Request-body schema planning, pure metadata-only request-body schema contract, historical runtime non-adoption proof, parser-readiness guard, and route-local parser proof now exist. The create-draft parser proof may now perform exactly one sanitized prepared-row write after sanitized preflight and prove readback through the existing GET seam. This document, the pure contract, and the parser proof do not add API clients, create UI, dispatch sends, exchange cases with labs, create status events, accept or hold lab cases, enable production flags, issue public links, upload/store attachments, call AI, start a pilot, or create PHI behavior.

## Purpose

The disabled-route proof, enabled metadata-only policy proof, pure request-body schema contract, parser-readiness guard, and route-local parser proof now exist for the external exchange/send draft route candidates. This plan records the body schema contract that `sync-backend/src/platform/caseProofExternalExchangeRequestBodyContract.ts` satisfies before any future exchange behavior may persist or dispatch from a body.

This answers only one static planning question:

```text
If a later slice defines metadata-only request-body schemas for draft preparation, what fields are allowed and what fields must fail closed?
```

It is not permission beyond the current create-draft prepared-row write/readback proof to create additional drafts, write other draft rows, dispatch sends, exchange cases with labs, write status events, accept lab cases, send missing-info requests, enable flags, or process PHI. Slice 104 separately permits the sanitized parser proof in `sync-backend/src/routes/caseProofExternalExchange.ts`; later slices narrowly added create-draft prepared-row write and readback proof only.

## Current Runtime Boundary

The current route posture is:

- `CASEPROOF_EXTERNAL_EXCHANGE_ENABLED=false` returns disabled `404` before auth and before body parsing;
- synthetic enabled POST requests are evaluated by parser proof only after auth, operator role, no query metadata, exactly one active membership, and allowed route policy, with the create-draft path allowed to write one metadata-only prepared row only after sanitized preflight;
- valid contract-shaped POST bodies return sanitized parser summaries without echoing body identifiers;
- any query string is rejected before account lookup without passing client query keys into policy evaluation;
- the route reads `request.body` only in the route-local parser-proof handler, does not define body schemas, and writes only the single metadata-only prepared row approved for the create-draft path after sanitized preflight.

Any later exchange implementation must preserve disabled `404` before body parsing while the flag is false.

## Future Body Schema Candidates

The only future request-body schema candidates are:

| Route candidate | Schema label | Body purpose |
|---|---|---|
| `POST /v1/caseproof/external-exchange/drafts` | `caseproof.externalExchangeDraftRequest.v1` | Prepare a non-dispatch draft from minimized metadata after server-derived account scope, routing, packet-review, and lab-lookup checks. |
| `POST /v1/caseproof/external-exchange/drafts/:draftId/confirm` | `caseproof.externalExchangeDraftConfirmation.v1` | Record explicit staff confirmation metadata for an existing draft without dispatching. |
| `POST /v1/caseproof/external-exchange/drafts/:draftId/cancel` | `caseproof.externalExchangeDraftCancellation.v1` | Record cancellation intent metadata for an existing draft without sending or writing lab acceptance. |
| `GET /v1/caseproof/external-exchange/drafts/:draftId` | none | No request body. Any body must fail closed. |

These labels are implemented by the pure contract and consumed only by the route-local parser proof. They are not database table names, queue topics, API client methods, UI actions, write approvals, send approvals, or production approvals.

## Shared Metadata Rules

Every future schema must be a strict allowlist:

- unknown keys rejected;
- recursive client-supplied boundary fields rejected;
- identifiers trimmed, bounded, and limited to safe identifier characters;
- booleans and enums accepted only as explicit allowlisted values;
- arrays bounded and limited to controlled enum items;
- no free-form comments, message bodies, patient names, case notes, or lab-response text;
- no URLs, credentialed values, tokens, images, files, attachment names, OCR text, AI prompts, model responses, raw delivery payloads, raw lab responses, or public-link values.

Account, actor, role, membership, source account, target lab, linked CaseProof account, routing permission, verified-lab status, and packet-review facts must be server-derived after authentication and active-account resolution. Client-provided versions of those facts must fail closed even if they match the server values.

## Draft Request Body

`caseproof.externalExchangeDraftRequest.v1` may contain only:

- `schemaVersion`: literal `caseproof.externalExchangeDraftRequest.v1`;
- `actionClass`: one of the pure non-dispatch contract action classes;
- `deliveryChannel`: one of the pure non-dispatch contract delivery-channel labels;
- `reviewedPacketId`: bounded safe identifier;
- `routingDecisionId`: bounded safe identifier;
- `routingDecisionVersion`: bounded safe identifier;
- `packetReviewVersion`: bounded safe identifier;
- `targetLabDirectoryEntryId`: bounded safe identifier;
- `idempotencyKey`: bounded safe identifier;
- `staffIntent`: literal `prepare_draft_only`;
- `clientDisplayVersion`: optional bounded safe identifier.

It must not contain draft persistence fields, account IDs, user IDs, actor IDs, roles, membership rows, source account IDs, target lab IDs, linked CaseProof account IDs, raw lab-directory rows, patient identifiers, case notes, OCR text, images, files, attachment names, public-link tokens, credentialed URLs, public URLs, AI prompt text, AI model responses, raw delivery payloads, raw lab responses, free-form messages, or PHI.

## Confirmation Body

`caseproof.externalExchangeDraftConfirmation.v1` may contain only:

- `schemaVersion`: literal `caseproof.externalExchangeDraftConfirmation.v1`;
- `draftVersion`: bounded safe identifier;
- `idempotencyKey`: bounded safe identifier;
- `staffIntent`: literal `confirm_draft_only`;
- `acknowledgedControls`: a bounded array containing only `human_review_required`, `explicit_staff_confirmation_required`, `no_autosend`, `metadata_only_audit_required`, `send_dispatch_forbidden`, and `production_phi_entry_not_allowed`.

Confirmation is not dispatch. A confirmation body must never authorize send delivery, lab exchange, lab acceptance, status-event writes, missing-info sends, public-link issuance, attachment storage, AI runtime, production flag enablement, or PHI entry.

## Cancellation Body

`caseproof.externalExchangeDraftCancellation.v1` may contain only:

- `schemaVersion`: literal `caseproof.externalExchangeDraftCancellation.v1`;
- `draftVersion`: bounded safe identifier;
- `idempotencyKey`: bounded safe identifier;
- `staffIntent`: literal `cancel_draft_only`;
- `cancellationReason`: one of `stale_review`, `wrong_lab`, `missing_required_info`, `staff_cancelled`, or `superseded_by_new_review`.

Cancellation is not lab acceptance, lab hold, missing-info send, status-event write, or audit persistence approval. A later runtime slice must keep cancellation metadata safe and non-PHI.

## Forbidden Boundary Keys

Any future schema, parser, or route-wrapper must fail closed if the body contains keys matching client-supplied identity, scope, PHI, delivery, storage, public-link, attachment, AI, or write boundaries. Examples include:

```text
accountId
sourceAccountId
targetLabId
linkedCaseProofAccountId
userId
actorId
role
membership
patient
patientName
patientIdentifier
caseNote
notes
ocrText
image
file
attachment
publicLink
publicUrl
token
credentialedUrl
prompt
modelResponse
deliveryPayload
labResponse
email
sms
phone
sendNow
dispatch
acceptLabCase
holdLabCase
writeStatusEvent
```

The pure contract uses a recursive forbidden-key scan. Runtime code still does not implement body parsing or consume that scan.

## Required Later Proof

Before any future behavior beyond the current route-local parser proof parses or persists from these bodies, a later slice must prove:

- disabled `404` still happens before auth and body parsing while `CASEPROOF_EXTERNAL_EXCHANGE_ENABLED=false`;
- the completed runtime non-adoption proof remains covered or is deliberately superseded;
- current synthetic enabled no-body behavior remains covered until the parser slice explicitly changes it;
- valid contract-shaped POST bodies either continue to fail closed before account lookup or are handled by an explicitly scoped parser without echoing body identifiers;
- malformed JSON, oversized JSON, multipart, binary, attachment-shaped, public-link-shaped, AI-shaped, delivery-shaped, and PHI-shaped bodies fail closed without echoing body content;
- account, actor, role, lab, linked account, and permission facts are server-derived;
- exactly one active membership is required before any draft posture is evaluated;
- all non-dispatch contract operational switches remain false;
- POST parser proof calls the draft store create method only from the create-draft route after sanitized prepared-draft preflight; `draftWriteReadiness` is route-level server-derived draft-write context/readiness only, `draftPreparationHandoff` is route-level draft-preparation handoff proof only, `draftPreparation` and `draftPreflight` are sanitized metadata-only proofs, `draftWrite` is sanitized metadata-only prepared-row write proof, and the no-body internal GET draft route uses only the store read method. No confirm/cancel store write, exchange store, status-event store, lab-acceptance store, queue, delivery integration, API client, UI, production flag enablement, broader POST draft persistence, or PHI behavior exists.

## Next Gate

The pure metadata-only request-body schema contract is implemented in `sync-backend/src/platform/caseProofExternalExchangeRequestBodyContract.ts`, and disabled/no-parse request-body schema runtime non-adoption proof is documented in `docs/caseproof-external-exchange-request-body-runtime-non-adoption.md`. Route-local parser proof now includes sanitized POST parser summaries plus the single create-draft prepared-row write/readback proof; later confirm/cancel writes, dispatch, exchange, status-event, UI, production flag, and PHI behavior remain separate until an explicitly scoped slice changes them.
