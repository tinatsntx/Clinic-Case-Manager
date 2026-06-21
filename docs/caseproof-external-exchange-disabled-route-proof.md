# CaseProof External Exchange Disabled Route Proof

Generated: 2026-06-21

Status: Disabled route implementation proof only. The four external exchange/send draft route manifest candidates are registered in the backend, but they return `404` before auth and before body parsing while `CASEPROOF_EXTERNAL_EXCHANGE_ENABLED=false`. This proof adds no enabled external exchange runtime, no auth integration, no account-store lookup, no lab-directory lookup, no draft table, no exchange table, no status-event table, no queue, no CaseProof draft/exchange/status/audit store or write, no dispatch, no send, no lab acceptance, no API client, no UI, no production flag enablement, and no PHI behavior.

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
- explicitly enabling the flag in a synthetic test still returns `501 external_exchange_route_not_implemented`, not an enabled exchange or send behavior.

## Static Boundaries

The route implementation:

- uses the pure `evaluateCaseProofExternalExchangeRoutePolicy` contract only for disabled-gate posture;
- registers exactly the four route manifest candidates;
- uses route-level `onRequest` so disabled requests exit before body parsing;
- does not import auth helpers or read `request.actor`;
- does not read `request.body` or `request.query`;
- does not import stores, database code, delivery integrations, public-link code, attachment/photo code, AI runtime code, or web/client code;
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
