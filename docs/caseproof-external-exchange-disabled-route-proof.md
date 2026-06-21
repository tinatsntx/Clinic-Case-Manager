# CaseProof External Exchange Disabled Route Proof

Generated: 2026-06-21

Status: Disabled route and surface-minimization proof. The four external exchange/send draft route manifest candidates are registered in the backend, but they return `404` before auth and before body parsing while `CASEPROOF_EXTERNAL_EXCHANGE_ENABLED=false`. When synthetically enabled, only those four candidates return safe policy verdict metadata, and only the three POST candidates may return an exact sanitized parser summary after auth, active-account scope, and route-policy gates. Unsupported external-exchange paths and methods return sanitized `404` under both flag states. This proof adds no new auth mode, no account-store method beyond enabled-route `listMembershipsForUser`, no lab-directory lookup, no draft table, no exchange table, no status-event table, no queue, no CaseProof draft/exchange/status/audit store or write, no dispatch, no send, no lab acceptance, no API client, no UI, no production flag enablement, and no PHI behavior.

## Registered Routes

The registered disabled-only route candidates are:

| Method | Path | Disabled behavior |
|---|---|---|
| `POST` | `/v1/caseproof/external-exchange/drafts` | `404` before auth and body parsing |
| `GET` | `/v1/caseproof/external-exchange/drafts/:draftId` | `404` before auth and body parsing |
| `POST` | `/v1/caseproof/external-exchange/drafts/:draftId/confirm` | `404` before auth and body parsing |
| `POST` | `/v1/caseproof/external-exchange/drafts/:draftId/cancel` | `404` before auth and body parsing |

The routes are registered only so disabled-route proof can be tested at HTTP level. They are not send routes, exchange routes, draft persistence routes, lab acceptance routes, status-event routes, public-link routes, attachment routes, AI routes, or PHI-entry routes.

## Disabled Proof

`sync-backend/tests/caseproofExternalExchangeRoutes.test.ts` proves:

- every candidate route returns `{ "error": "not_found" }` with status `404` while disabled;
- unauthenticated, dev-auth, token-auth-style, viewer, operator, and admin-shaped requests still receive disabled `404`;
- malformed JSON, oversized JSON, urlencoded, multipart, binary, attachment-shaped, public-link-shaped, AI-shaped, and raw delivery-shaped POST payloads return disabled `404`;
- disabled requests do not expose parser, body-size, auth, or role errors;
- fake account stores, fake lab-directory stores, and a throwing fetch function are not touched;
- unsupported external-exchange paths and unsupported methods return sanitized `404` with no policy/parser summary under both disabled and enabled flag states;
- explicitly enabling the flag in synthetic tests returns only safe policy verdict metadata for the four registered candidates and exact sanitized parser summaries for valid POST bodies after auth/account-scope/route-policy gates, not draft persistence, exchange, dispatch, or send behavior.

## Static Boundaries

The route implementation:

- uses the pure `evaluateCaseProofExternalExchangeRoutePolicy` contract for disabled-gate posture and enabled synthetic metadata-only policy verdicts;
- registers exactly the four route manifest candidates;
- uses route-level `onRequest` so disabled requests, query metadata, invalid account scope, and GET bodies exit before parser summaries;
- uses the existing backend auth helper only for enabled registered candidates and does not introduce a new auth mode or read `request.actor`;
- uses only `listMembershipsForUser` to derive exactly one active account scope for enabled registered candidates;
- reads `request.body` only in the route-local parser proof handler for the three enabled POST candidates and does not read `request.query`;
- does not import lab-directory stores, database code, delivery integrations, public-link code, attachment/photo code, AI runtime code, or web/client code;
- is registered exactly once from `sync-backend/src/app.ts`.

## What This Slice Does Not Implement

This slice does not add:

- enabled route behavior;
- auth integration or account-scoped authorization enforcement;
- active account resolution;
- API client methods;
- web UI;
- iOS runtime behavior;
- account switching;
- database migrations;
- draft or exchange persistence;
- status-event persistence;
- queue jobs;
- CaseProof draft, exchange, status, audit, upsert, or seed writes;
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

## Next Gate

Enabled synthetic metadata-only route policy adoption now derives auth and active account scope server-side, proves duplicate or ambiguous memberships fail closed, keeps response fields minimized, and continues to keep dispatch, lab exchange, CaseProof stores/writes, status events, lab acceptance, public links, attachment storage, AI runtime, production flag enablement, and PHI behavior disabled. Request-body schema planning is documented in `docs/caseproof-external-exchange-request-body-schema-plan.md` as docs/static guard only; a later pure/unwired schema contract must preserve no-autosend and no-write posture.
