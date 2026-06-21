# CaseProof External Exchange Route Policy Contract

Generated: 2026-06-21

Status: Pure route-policy contract only. This contract is not a backend route, does not register routes, parse request bodies, create API clients, create UI, write data, dispatch sends, exchange cases with labs, create status events, accept or hold cases, enable production flags, issue public links, upload/store attachments, call AI, start a pilot, or create PHI behavior.

## Purpose

Slice 92 documented the future external exchange/send route manifest. This contract turns that manifest into a pure policy evaluator for future route metadata without implementing any route and preserves disabled 404 before auth and body parsing.

The evaluator answers only:

```text
Does this already-normalized future route request match the allowed metadata-only route manifest?
```

An `allowed_metadata_only` result is not send permission, lab exchange permission, route registration permission, write permission, status-event permission, lab acceptance permission, public-link permission, attachment permission, AI permission, production flag permission, pilot permission, or PHI permission.

## Inputs

The evaluator accepts only strict metadata:

- `externalExchangeRoutesEnabled`;
- `authenticated`;
- server-derived `activeAccountScope`;
- operation label: `create_draft`, `read_draft`, `confirm_draft`, or `cancel_draft`;
- HTTP method label: `GET` or `POST`;
- body class label: `none`, `metadata_only_draft_request`, `metadata_only_staff_confirmation`, or `metadata_only_cancellation`;
- optional safe draft ID.

It does not accept raw request bodies, patient identifiers, case notes, OCR text, image/file bytes, attachment names, public-link tokens, credentialed URLs, public URLs, AI prompt text, AI model responses, raw delivery payloads, raw lab responses, account IDs, actor IDs, user IDs, roles, membership rows, lab linkage fields, or free-form PHI.

Client-supplied account, actor, role, membership, lab, send-approval, exchange-approval, route, or delivery boundary fields fail closed.

## Route Manifest

Allowed metadata candidates are:

| Operation | Method | Route template | Body class |
|---|---|---|---|
| `create_draft` | `POST` | `/v1/caseproof/external-exchange/drafts` | `metadata_only_draft_request` |
| `read_draft` | `GET` | `/v1/caseproof/external-exchange/drafts/:draftId` | `none` |
| `confirm_draft` | `POST` | `/v1/caseproof/external-exchange/drafts/:draftId/confirm` | `metadata_only_staff_confirmation` |
| `cancel_draft` | `POST` | `/v1/caseproof/external-exchange/drafts/:draftId/cancel` | `metadata_only_cancellation` |

These are route-template labels only. The contract does not register them.

## Fail-Closed Rules

The evaluator returns:

- disabled `404` posture before auth and body parsing when external exchange routes are disabled;
- unauthenticated when enabled metadata lacks authenticated actor proof;
- active-account-required when server-derived active account scope is missing or invalid;
- forbidden-role when the active membership role is below `operator`;
- invalid-request for unknown operations, method/body mismatches, draft ID mistakes, unexpected keys, or client boundary fields;
- allowed metadata only for exact manifest matches.

`confirm_draft` still is not a send route. It only confirms that the metadata label is shaped correctly for a later policy chain.

## Result Shape

Results contain only:

- status;
- HTTP status;
- operation;
- method;
- route template label;
- body class label;
- required role label;
- `routePolicyAllowed`;
- false operational switches;
- safe reason codes.

All operational switches remain false:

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

## What This Slice Does Not Implement

This slice does not add:

- backend routes;
- route registration;
- route consumers;
- request-body parsing;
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

## Next Gate

The disabled-route implementation proof and enabled synthetic metadata-only route policy adoption now consume this pure route-policy contract without adding draft persistence, request-body parsing, sends, exchange, writes, or PHI behavior. Request-body schema planning is documented in `docs/caseproof-external-exchange-request-body-schema-plan.md` as docs/static guard only. A later slice may add a pure/unwired metadata-only request-body schema contract only after disabled HTTP tests, boundary tests, platform export tests, runtime token scans, account-scope fail-closed proof, and no-autosend proof remain covered.
