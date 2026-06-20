# CaseProof Lab Directory API Policy Contract

Generated: 2026-06-20

Status: pure policy contract and tests only. This slice does not add backend routes, route registration, service wiring, web API client methods, UI, auth behavior changes, runtime reads or writes, seed data, production flag enablement, public or no-login links, lab exchange, uploads or storage, AI/model calls, case packet behavior, missing-info behavior, routing-decision behavior, or PHI behavior.

## Purpose

`sync-backend/src/platform/labDirectoryApiPolicy.ts` defines the future read-only lab-directory API route decision contract before those routes exist.

The policy answers one narrow question:

```text
Given disabled flag state, authenticated actor state, active account scope, operation, and optional entry id, should the future list/detail route behave as disabled, unauthenticated, active-account-required, invalid-request, or allowed?
```

It is not a route. It is not runtime behavior. It is not app wiring. It does not call the Postgres store. It does not read a database. It does not return lab-directory entries.

## Policy Rules

- Disabled lab-directory flag state returns `disabled_not_found` with HTTP `404`.
- The disabled result is independent of authentication, active account, operation, entry id, or spoofed account fields, preserving 404 before auth.
- When enabled, unauthenticated access returns `unauthenticated` with HTTP `401`.
- When enabled and authenticated, a valid active account scope is required.
- Missing or invalid active account scope fails closed with `active_account_required`.
- List operation requires no entry id.
- Detail operation requires a valid entry id.
- Client-provided accountId/userId boundaries are forbidden; the active account scope is the only future account boundary.
- Allowed means read-only internal API policy is satisfied; it is not authorization for lab exchange.
- Allowed does not imply write permission.
- Allowed does not imply public link access.
- Allowed does not imply PHI access.

## Output Contract

The policy returns only:

- `status`;
- `httpStatus`;
- `reasonCodes`.

It does not return:

- `accountId`;
- `userId`;
- display names;
- raw active account scope;
- lab-directory entries;
- raw DB rows;
- patient data;
- case packet data;
- missing-info drafts;
- routing decisions;
- attachments;
- OCR;
- AI output;
- PHI.

Results and reason-code arrays are frozen defensive copies.

## Static Boundary

`sync-backend/tests/platformLabDirectoryApiPolicy.test.ts` proves the policy:

- preserves disabled 404 before auth;
- requires authenticated actor and active account scope when enabled;
- rejects client-provided accountId/userId boundary fields;
- handles list/detail request validation deterministically;
- returns minimized schema-safe frozen results;
- does not authorize lab exchange, writes, public links, or PHI access;
- remains route-free, web-free, and runtime-unwired.

The broader import boundary is documented in `docs/caseproof-lab-directory-import-boundary.md`; this policy contract must remain test/planning-only until a separately owner-approved route slice intentionally consumes it.

Future route implementation must use this policy or equivalent tests before adding internal read-only lab-directory routes.

## Future Route Gate

The future route implementation is still blocked until Tina provides this exact phrase:

```text
Approved: implement the read-only internal CaseProof lab directory API routes.
```

Approval for this pure policy contract does not approve routes, route registration, service wiring, web client/UI, writes, production enablement, lab exchange, public links, uploads/storage, AI/model calls, or PHI behavior.
