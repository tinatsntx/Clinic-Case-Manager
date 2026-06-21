# CaseProof External Exchange And Send Route Manifest Plan

Generated: 2026-06-20

Status: Historical docs/static route-manifest planning guard. This document did not register routes, parse request bodies, create API clients, create UI, write data, dispatch sends, exchange cases with labs, create status events, accept or hold cases, enable production flags, issue public links, upload/store attachments, call AI, start a pilot, or create PHI behavior.

## Purpose

At the time of this route-manifest slice, the external exchange/send flag and pure non-dispatch contract existed, but no route surface existed. Later slices superseded the route-absent posture with disabled-route proof, enabled synthetic metadata-only route policy adoption, and route-local parser proof for only these same draft candidates.

This slice answers only one static planning question:

```text
If a later slice proposes external exchange/send preparation routes, what exact route manifest and disabled-before-parse proof must it satisfy?
```

The answer is not permission to implement those routes. It is not permission to send, exchange, write, accept, hold, create status events, call delivery integrations, enable `CASEPROOF_EXTERNAL_EXCHANGE_ENABLED`, or process PHI.

## Future Route Manifest Candidates

The future route surface is limited to draft preparation and inspection. There is no direct send route in this manifest.

| Method | Path | Body class | Required role | Account scope | Disabled behavior |
|---|---|---|---|---|---|
| `POST` | `/v1/caseproof/external-exchange/drafts` | minimized metadata-only draft request | `operator` or stricter | server-derived active account scope with exactly one active actor membership | route absent or `404` before auth and before body parsing while `CASEPROOF_EXTERNAL_EXCHANGE_ENABLED=false` |
| `GET` | `/v1/caseproof/external-exchange/drafts/:draftId` | none | `operator` or stricter | server-derived active account scope and draft owner account match | route absent or `404` before auth and before body parsing while `CASEPROOF_EXTERNAL_EXCHANGE_ENABLED=false` |
| `POST` | `/v1/caseproof/external-exchange/drafts/:draftId/confirm` | minimized explicit staff-confirmation metadata | `operator` or stricter | server-derived active account scope and draft owner account match | route absent or `404` before auth and before body parsing while `CASEPROOF_EXTERNAL_EXCHANGE_ENABLED=false` |
| `POST` | `/v1/caseproof/external-exchange/drafts/:draftId/cancel` | minimized cancellation metadata | `operator` or stricter | server-derived active account scope and draft owner account match | route absent or `404` before auth and before body parsing while `CASEPROOF_EXTERNAL_EXCHANGE_ENABLED=false` |

These candidates started as planning labels only. Later disabled-route proof registered only these documented draft candidates, but this historical route-manifest slice itself did not create route files, API client methods, UI actions, queue names, table names, delivery adapter names, production approvals, or public routes.

The future `confirm` candidate still must not dispatch a send or exchange a case. A separate later dispatch/send gate would have to prove delivery-channel integration, metadata-only audit, retry safety, support ownership, rollback, PHI posture, production gate behavior, and explicit operational approval before any real delivery action exists.

## Allowed Future Request Body Fields

A future `POST /v1/caseproof/external-exchange/drafts` request body may only propose controlled, already-minimized metadata:

- action class from the pure non-dispatch contract;
- reviewed packet ID or draft ID;
- routing decision ID or version;
- target lab-directory entry ID;
- delivery-channel label;
- idempotency key;
- explicit staff-confirmation intent;
- client display version or ETag for stale-state detection.

The body must not accept account IDs, user IDs, actor IDs, roles, membership data, raw lab rows, linked CaseProof account IDs, patient identifiers, case notes, OCR text, image/file bytes, attachment names, public-link tokens, credentialed URLs, public URLs, AI prompt text, AI model responses, raw delivery payloads, raw lab responses, or free-form PHI.

Any future account, actor, membership, lab linkage, and permission facts must be server-derived after authentication and active-account resolution. Client-provided boundary fields must fail closed even when they match server values.

## Disabled-Route Proof Required Later

Before any future route is registered, disabled-route tests must prove that with `CASEPROOF_EXTERNAL_EXCHANGE_ENABLED=false`:

- every candidate path returns `404`;
- unauthenticated requests still return `404`, not `401` or `403`;
- malformed JSON returns `404` and does not expose parser errors;
- oversized JSON returns `404` before body parsing;
- multipart, binary, attachment-shaped, public-link-shaped, AI-shaped, and raw delivery payload requests return `404` before body parsing;
- query-string account, user, lab, role, approval, send, exchange, public-link, attachment, AI, or PHI boundary fields are ignored and still return `404`;
- no audit, log, metric, queue, database, email, SMS, portal, webhook, EDI, AI, upload, storage, or public-link side effect occurs.

If the implementation uses route non-registration instead of an on-request disabled handler, the same proof still applies: disabled requests must disappear as `404` before auth and before body parsing.

## Future Enabled-Route Preconditions

If a later slice proposes enabling these routes in non-production synthetic mode, it must first prove:

- authenticated actor from backend-verified auth;
- exactly one active account scope for the request;
- active non-deleted account membership for the actor and account;
- duplicate or ambiguous active memberships fail closed;
- membership role is `operator` or stricter for every candidate route;
- source account, reviewed packet, routing decision, lab-directory entry, verified-lab lookup posture, and draft posture all share the server-derived active account scope;
- the pure external exchange/send non-dispatch contract returns only a non-dispatch draft posture;
- no autosend after packet review, AI review, lab lookup, route decision, public-link eligibility, attachment upload, or pilot eligibility;
- public-link, attachment/photo, AI runtime, lab acceptance, status-event write, delivery integration, and production PHI gates remain separate.

These preconditions are not implemented by this slice.

## Future Response Shape

A future enabled response may contain only metadata-safe fields:

- status;
- draft ID;
- action class;
- delivery-channel label;
- target lab-directory entry ID;
- routing decision version;
- packet-review version;
- idempotency posture;
- false operational switches;
- safe reason codes.

It must not contain patient identifiers, case notes, OCR text, images, files, attachment names, credentialed URLs, public URLs, public-link tokens, prompt text, model responses, raw delivery payloads, raw lab responses, account IDs intended for display, linked CaseProof account IDs, or free-form PHI.

The later pure GET draft read contract narrows the read-draft response further: it excludes source account IDs, created-by account IDs, target lab IDs, linked CaseProof account IDs, idempotency digests, routing IDs, packet IDs, raw payloads, public URLs, attachment fields, AI fields, and PHI, and is adopted only by the no-body internal GET draft route.

Every future response must keep these operational switches false until separate route slices prove otherwise:

```text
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

## Static Non-Implementation Boundary

This planning slice must not add:

- backend route files;
- route registration;
- route consumers;
- API client methods;
- web UI;
- iOS runtime behavior;
- account switching;
- auth integration changes;
- account-scoped authorization runtime enforcement;
- database migrations;
- exchange tables;
- draft tables;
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

## Next Gate

The pure external exchange/send route-policy contract, disabled HTTP route proof, and enabled synthetic metadata-only route policy adoption are now the guards after this docs/static route-manifest slice. The route proof registers only the documented draft candidates, keeps disabled `404` before auth and body parsing while `CASEPROOF_EXTERNAL_EXCHANGE_ENABLED=false`, and returns safe policy verdict metadata only after the existing backend auth role gate and exactly-one-active-membership check when synthetically enabled. It rejects any query string before account lookup without passing client query keys into policy evaluation, and remains write-free, dispatch-free, production-disabled, body-parse-free, and PHI-free.
