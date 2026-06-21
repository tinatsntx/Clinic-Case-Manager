# CaseProof External Exchange Request Body Contract

Generated: 2026-06-21

Status: Pure request-body schema contract with one route-local parser-proof consumer. Runtime non-adoption proof is complete separately in `docs/caseproof-external-exchange-request-body-runtime-non-adoption.md`, and Slice 104 adopts the evaluator only inside `sync-backend/src/routes/caseProofExternalExchange.ts` for sanitized parser proof. This contract is not a backend route parser by itself, does not register routes, create API clients, create UI, write data, persist drafts, dispatch sends, exchange cases with labs, create status events, accept or hold cases, enable production flags, issue public links, upload/store attachments, call AI, start a pilot, or create PHI behavior.

## Purpose

The request-body schema plan named the future metadata-only bodies for external exchange draft preparation. This pure contract turns those names into strict allowlisted schemas and a deterministic evaluator for already-provided candidate objects.

The evaluator answers only:

```text
Does this candidate body match a metadata-only request-body schema, without granting runtime parser, draft persistence, send, exchange, write, or PHI permission?
```

A `schema_allowed_metadata_only` result is not route parsing permission, route registration permission, draft persistence permission, send permission, lab exchange permission, status-event permission, lab acceptance permission, public-link permission, attachment permission, AI permission, production flag permission, pilot permission, or PHI permission.

## Schemas

Allowed schema labels are:

| Schema label | Body class | Purpose |
|---|---|---|
| `caseproof.externalExchangeDraftRequest.v1` | `metadata_only_draft_request` | Minimized metadata for future draft preparation. |
| `caseproof.externalExchangeDraftConfirmation.v1` | `metadata_only_staff_confirmation` | Minimized explicit staff confirmation metadata. |
| `caseproof.externalExchangeDraftCancellation.v1` | `metadata_only_cancellation` | Minimized cancellation intent metadata. |
| none | `none` | No request body. |

All schemas are strict. Unknown keys fail closed. Identifiers are trimmed, bounded, and limited to safe identifier characters. Client-supplied boundary fields fail closed recursively, even when nested; client-supplied boundary fields fail closed.

## Result Shape

Results contain only:

- status;
- schema version;
- body class;
- `requestBodySchemaAllowed`;
- false operational switches;
- required controls;
- safe reason codes.

All operational switches remain false:

```text
routeBodyParsingAllowed: false
draftPersistenceAllowed: false
sendDispatchAllowed: false
labExchangeAllowed: false
statusEventWriteAllowed: false
labAcceptanceWriteAllowed: false
writesAllowed: false
routeEnablementAllowed: false
featureFlagEnablementAllowed: false
publicLinkAllowed: false
attachmentStorageAllowed: false
aiRuntimeAllowed: false
productionPhiEntryAllowed: false
```

## Forbidden Inputs

The contract rejects client-provided account, actor, role, membership, lab, linked account, patient, note, OCR, attachment, file, URL, token, prompt, model response, delivery payload, lab response, send, dispatch, lab-acceptance, hold, status-write, storage, and AI boundary fields.

Allowed draft metadata never includes patient names, patient identifiers, free-form messages, case notes, OCR text, image/file bytes, public URLs, credentialed URLs, tokens, raw delivery payloads, raw lab responses, AI prompts, AI responses, or PHI.

## What This Slice Does Not Implement

This slice does not add:

- backend body parsing;
- route registration;
- route consumers;
- API client methods;
- web UI;
- iOS runtime behavior;
- account switching;
- auth integration changes;
- account-scoped authorization runtime enforcement;
- database migrations;
- draft tables;
- exchange tables;
- status-event tables;
- queue jobs;
- writes, upserts, seeds, or audit rows;
- delivery-channel integrations;
- email, SMS, portal, webhook, or EDI sends;
- lab acceptance or hold writes;
- missing-info sends;
- retry behavior;
- public/no-login links;
- file upload, download, preview, or storage;
- AI/model calls;
- production flag enablement;
- owner-approved true window;
- pilot start;
- PHI behavior.

## Runtime Non-Adoption Proof

The disabled/no-parse runtime non-adoption proof is complete as historical evidence. Slice 104 now allows a single route-local parser proof after auth, operator role, no query metadata, exactly one active membership, and allowed route policy. Responses still do not echo body identifiers, and the parser proof still adds no draft persistence, dispatch, writes, public links, attachments, AI, or PHI behavior.

## Next Gate

A later runtime parser slice remains separate. It may parse request bodies only if disabled `404` still happens before auth and body parsing, enabled POST parser behavior is explicitly scoped, malformed/oversized/multipart/attachment/public-link/AI/delivery/PHI-shaped bodies fail closed without echoing content, active account scope is server-derived, exactly one active membership is required, body identifiers are not echoed, and every non-dispatch/write/PHI switch remains false unless a later tracked gate changes that scope.
