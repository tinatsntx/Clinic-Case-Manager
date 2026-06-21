# CaseProof External Exchange Enabled Route Policy Adoption

Generated: 2026-06-21

Status: Enabled synthetic metadata-only route policy adoption only. The four external exchange/send draft route manifest candidates can now return the pure route-policy verdict when `CASEPROOF_EXTERNAL_EXCHANGE_ENABLED=true`, but they still do not parse request bodies, create drafts, write data, exchange cases, send messages, create status events, accept or hold lab cases, create API clients, create UI, enable production flags, or create PHI behavior.

## What Changed

The existing disabled route proof is preserved:

- while `CASEPROOF_EXTERNAL_EXCHANGE_ENABLED=false`, every candidate route returns `404 not_found`;
- disabled requests exit from `onRequest` before auth and before body parsing;
- malformed, oversized, multipart, binary, attachment-shaped, public-link-shaped, AI-shaped, and raw delivery-shaped POST payloads still return disabled `404`.

When the flag is enabled in synthetic tests, the route now:

- authenticates with the existing backend auth helper;
- requires a backend-verified actor role of `operator` or stricter;
- derives active account scope only from the existing read-only CaseProof account store;
- fails closed unless exactly one active, non-deleted membership exists for the actor;
- calls `evaluateCaseProofExternalExchangeRoutePolicy` with route metadata labels only;
- returns `{ policy: ... }` using the pure policy result shape after the existing backend auth role gate passes.

The route does not read `request.body`, does not parse raw POST payloads, and rejects any enabled POST body by header before account lookup. Any query string is also rejected before account lookup with generic invalid-request policy metadata; client query keys or values are not passed into the policy evaluator or echoed, including spoofed account, user, role, lab, send, exchange, public-link, attachment, AI, or PHI boundary fields.

## Response Shape

Enabled synthetic policy responses contain only the route-policy result:

- status;
- HTTP status;
- operation label;
- method label;
- route template label;
- body class label;
- required role label;
- `routePolicyAllowed`;
- false operational switches;
- safe reason codes.

The response does not include active account IDs, user IDs, membership IDs, display names, lab rows, linked CaseProof account IDs, patient identifiers, case notes, OCR text, image/file bytes, attachment names, credentialed URLs, public URLs, public-link tokens, prompt text, model responses, raw delivery payloads, raw lab responses, or free-form PHI.

Every operational switch remains false:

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

## Fail-Closed Coverage

The route tests prove:

- unauthenticated enabled requests return the pure unauthenticated policy verdict;
- viewer actors fail through the existing auth role gate before account lookup;
- missing, inactive, deleted, revoked, invalid, duplicate, or ambiguous active memberships fail closed;
- active membership roles below `operator` fail closed through the pure policy;
- enabled POST bodies return metadata-only `400 invalid_request` before parser errors or account lookup;
- any query string returns generic metadata-only `400 invalid_request` before account lookup and without passing client query keys into policy evaluation;
- fake lab-directory stores and throwing fetch functions are not touched.

## What This Slice Does Not Implement

This slice does not add:

- request-body parsing;
- request-body schemas;
- draft IDs beyond route parameters;
- draft persistence;
- exchange persistence;
- status-event persistence;
- queue jobs;
- CaseProof draft, exchange, status, audit, upsert, or seed writes;
- lab-directory lookup;
- verified-lab live lookup;
- route consumers;
- API client methods;
- web UI;
- iOS runtime behavior;
- account switching;
- account-scoped case filtering;
- database migrations;
- email, SMS, portal, webhook, or EDI delivery;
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

## Production Posture

`CASEPROOF_EXTERNAL_EXCHANGE_ENABLED` remains default false. Production preflight and the PHI production gate still require it to be explicitly false, so this enabled metadata-only verdict path is local/synthetic proof only.

## Next Gate

Request-body schema planning now lives in `docs/caseproof-external-exchange-request-body-schema-plan.md` as docs/static guard only. A later slice may add a pure/unwired metadata-only request-body schema contract, but it must preserve no-parse route behavior until a separate runtime slice, continue to reject account/user/role/lab boundary fields, avoid draft stores and writes, and keep dispatch, lab exchange, status events, lab acceptance, public links, attachment storage, AI runtime, production flag enablement, and PHI behavior disabled.
