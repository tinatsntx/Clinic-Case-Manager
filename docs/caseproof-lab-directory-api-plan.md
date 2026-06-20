# CaseProof Lab Directory API Plan

Generated: 2026-06-19
Updated: 2026-06-20

Status: route/API implementation plan and static guard only. The schema-only SQL migration, restore-drill count coverage, disabled flag scaffold, and read-only Postgres store now exist, but this slice does not add runtime routes, route registration, service wiring, UI, web API client methods, auth or config behavior changes, runtime writes, seeds, production flag enablement, public or no-login links, lab exchange, uploads or storage, AI/model calls, case packet tables, missing-info tables, routing-decision tables, or PHI behavior.

## Purpose

The lab-directory contract, row mapper, memory proof, implemented read-only Postgres store, minimized API DTO, and pure API policy contract define metadata-only lookup and route-decision semantics. This document plans the future internal read-only API surface that may expose minimized lab-directory entries after route implementation is separately approved.

This plan does not implement those routes.

The pure API policy contract is documented in `docs/caseproof-lab-directory-api-policy-contract.md` and implemented in `sync-backend/src/platform/labDirectoryApiPolicy.ts`. It is not a route, does not call the store, and adds no runtime behavior.

The lab-directory dependency order is summarized in `docs/caseproof-lab-directory-implementation-dependency-matrix.md`. Internal API routes come after schema, restore-drill, disabled flag scaffolding, and read-only Postgres store implementation.

The future synthetic acceptance smoke path is documented in `docs/caseproof-lab-directory-acceptance-smoke-plan.md`; its internal API proof requires authenticated actor, active account scope, no global entry lookup, minimized DTO fields, and no POST/PUT/PATCH/DELETE routes after separate implementation approvals.

## Future Route Candidates

Future internal route candidates:

```http
GET /v1/caseproof/lab-directory
GET /v1/caseproof/lab-directory/:entryId
```

These future routes must be internal, authenticated, read-only, and gated. They are not public/no-login routes and must not be used for lab exchange.

## Future Policy Adoption

The future route slice must adopt `evaluateCaseProofLabDirectoryApiPolicy` before any lab-directory store read or DTO mapping, or it must add equivalent route-level tests in the same owner-approved commit. This policy decision must be based only on server-derived flag state, authenticated actor state, active account scope, operation, and optional entry id.

Future routes must not accept `accountId`, `userId`, or active-account boundary values from query params, path params, request bodies, or web client arguments. The active account scope remains the only account boundary.

The policy must preserve disabled 404 before auth. When the policy returns `allowed`, the route may continue only to read-only metadata lookup for the active account; `allowed` does not authorize writes, lab exchange, public links, uploads/storage, AI/model calls, case packets, missing-info, routing decisions, or PHI access.

Until Tina provides the exact API route approval phrase, static guards must keep `labDirectoryApiPolicy` and `evaluateCaseProofLabDirectoryApiPolicy` out of app, route, service, web client, and UI runtime paths. The route-implementation slice that intentionally wires the policy must update those guards in the same owner-approved commit.

## Future Response Shape

The minimized DTO contract is now documented in `docs/caseproof-lab-directory-api-dto-contract.md` and implemented as a pure, unwired mapper in `sync-backend/src/platform/labDirectoryApiDto.ts`. Future routes should reuse that contract rather than returning raw directory entries or database rows.

The future list endpoint should return only minimized lab-directory entries safe for internal display:

```ts
id
entryKind
displayName
connectionStatus
caseProofVerificationStatus
manualPacketAllowed
seamlessExchangeEligible
synthetic
```

The future single-entry endpoint must use the same minimized shape.

The future response must not include:

- `createdByAccountId`
- `owningAccountId`
- `linkedCaseProofAccountId`
- raw DB rows
- case packets
- missing-info drafts
- routing decisions
- patient data
- case data
- attachments
- OCR
- AI output
- PHI

If internal diagnostics later need account IDs, that must be a separate admin-only plan and owner-approved slice, not this route.

## Required Future Runtime Behavior

A future implementation must:

- preserve the pure API policy behavior or equivalent tests;
- require an authenticated actor;
- require an active CaseProof account scope;
- use the active account's `accountId` as `created_by_account_id`;
- call only read-only lab-directory store methods;
- list only entries for the active account;
- fetch detail by `(activeAccountId, entryId)`, never by global entry ID;
- return minimized DTOs only;
- fail closed if no active account is selected;
- remain behind implemented disabled flag scaffold `CASEPROOF_LAB_DIRECTORY_ENABLED=false`;
- remain blocked in production preflight and PHI gates until explicitly approved.

`CASEPROOF_LAB_DIRECTORY_ENABLED` is implemented only as disabled config/preflight/PHI-gate scaffolding and is further described in `docs/caseproof-lab-directory-feature-flag-plan.md`. This API plan does not add routes, stores, web clients, UI, production enablement, lab exchange, writes, or PHI behavior.

The pure policy contract preserves disabled 404 before auth, rejects client-provided `accountId`/`userId` boundary fields, and treats an allowed read decision as non-authorization for lab exchange, writes, public links, or PHI access.

## Explicit Non-Goals

The future route must not:

- create labs;
- update labs;
- delete labs;
- invite labs;
- verify labs;
- send cases;
- create packets;
- expose account IDs;
- perform account switching;
- expose PHI;
- expose public or no-login links;
- perform lab exchange;
- upload or store files;
- call AI/model services.

## Future Implementation Tests

A future route implementation slice must test:

- 404/disabled behavior when `CASEPROOF_LAB_DIRECTORY_ENABLED=false`;
- unauthenticated requests are rejected;
- active account scope is required;
- no active account returns fail-closed behavior;
- list uses active account ID only;
- detail uses `(activeAccountId, entryId)` only;
- foreign account entries are not returned;
- response fields are exact and minimized;
- linked account IDs are not exposed;
- raw DB rows are not exposed;
- case, lab packet, routing, patient, attachment, OCR, AI, payload, and PHI fields are not exposed;
- POST, PUT, PATCH, and DELETE methods are absent;
- production preflight and PHI gate require `CASEPROOF_LAB_DIRECTORY_ENABLED=false` until a future approved window exists.

## Required Future Approval Phrase

Future route implementation is blocked until Tina provides this exact phrase:

```text
Approved: implement the read-only internal CaseProof lab directory API routes.
```

Approval for these future routes would not approve SQL migration changes, new store behavior, writes, UI, production flag enablement, lab exchange, public links, uploads/storage, AI/model calls, or PHI behavior.

## Existing Blockers Preserved

The SQL migration approval phrase has been used for the schema-only migration:

```text
Approved: create the schema-only CaseProof migration 019_caseproof_lab_directory.sql for tables caseproof_lab_directory_entries, with no runtime routes, writes, UI, production enablement, or PHI behavior.
```

The Postgres store approval phrase has already been used for the platform-local read-only store:

```text
Approved: implement the read-only CaseProof Postgres lab directory store.
```

The future API routes must not be implemented before those prerequisites exist and are verified.
