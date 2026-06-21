# CaseProof External Exchange Request Body Runtime Non-Adoption

Generated: 2026-06-21

Status: Slice 99 runtime non-adoption proof only. The pure request-body schema contract exists, but backend routes still do not adopt it as a route parser.

## Purpose

This slice proves that the current external exchange route runtime treats request bodies only as a disallowed "body present" signal. It does not parse, validate, transform, persist, or route based on request-body schema content.

The proof explicitly covers valid contract-shaped POST bodies for:

- `caseproof.externalExchangeDraftRequest.v1`;
- `caseproof.externalExchangeDraftConfirmation.v1`;
- `caseproof.externalExchangeDraftCancellation.v1`.

Those valid contract-shaped POST bodies are rejected before account lookup and without echoing body identifiers such as schema versions, reviewed packet IDs, routing decision IDs, draft versions, idempotency keys, or lab-directory entry IDs.

## Runtime Boundary

The runtime route:

- returns disabled `404` before auth and body parsing while `CASEPROOF_EXTERNAL_EXCHANGE_ENABLED=false`;
- rejects synthetically enabled POST bodies by header before account lookup;
- does not import `caseProofExternalExchangeRequestBodyContract`;
- does not call `evaluateCaseProofExternalExchangeRequestBodySchema`;
- does not read `request.body`;
- does not define body schemas;
- does not add `preValidation`, `preHandler`, content-type parsers, or `JSON.parse`;
- does not persist drafts;
- does not dispatch sends;
- does not exchange cases with labs;
- does not write status events;
- does not accept or hold lab cases;
- does not issue public links;
- does not upload or store attachments;
- does not call AI;
- does not enable production flags;
- does not create PHI behavior.

## What This Slice Does Not Implement

This slice adds no route parser, no route consumer, no API client, no UI, no account switching, no auth integration change, no migration, no draft table, no exchange table, no status-event table, no queue job, no write/upsert/seed/audit row, no delivery integration, no public/no-login link, no file storage, no AI/model call, no production flag enablement, no pilot start, and no PHI behavior.

## Next Gate

A later parser slice remains separate. It must explicitly scope parser behavior, keep disabled `404` before body parsing, prove malformed and risky bodies fail closed without echoing content, preserve server-derived account scope and exactly-one-active-membership requirements, and keep every non-dispatch, write, public-link, attachment, AI, production-flag, and PHI switch false unless a later tracked gate changes that scope.
