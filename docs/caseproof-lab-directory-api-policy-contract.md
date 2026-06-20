# CaseProof Lab Directory API Policy Contract

Generated: 2026-06-20

Status: pure policy contract consumed only by the approved internal read-only backend lab-directory routes. This contract and its route adoption do not add web API client methods, UI, auth behavior changes, runtime writes, seed data, production flag enablement, public or no-login links, lab exchange, uploads or storage, AI/model calls, case packet behavior, missing-info behavior, routing-decision behavior, or PHI behavior.

## Purpose

`sync-backend/src/platform/labDirectoryApiPolicy.ts` defines the read-only lab-directory API route decision contract consumed by `sync-backend/src/routes/caseProofLabDirectory.ts`.

The policy answers one narrow question:

```text
Given disabled flag state, authenticated actor state, active account scope, operation, and optional entry id, should the list/detail route behave as disabled, unauthenticated, active-account-required, invalid-request, or allowed?
```

It is not itself a route, store, or database reader. The approved route calls it before any lab-directory store read; the policy module does not call the Postgres store, read a database, or return lab-directory entries.

## Policy Rules

- Disabled lab-directory flag state returns `disabled_not_found` with HTTP `404`.
- The disabled result is independent of authentication, active account, operation, entry id, or spoofed account fields, preserving 404 before auth.
- When enabled, unauthenticated access returns `unauthenticated` with HTTP `401`.
- When enabled and authenticated, a valid active account scope is required.
- Missing or invalid active account scope fails closed with `active_account_required`.
- List operation requires no entry id.
- Detail operation requires a valid entry id.
- Client-provided accountId/userId boundaries are forbidden; the active account scope is the only account boundary.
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
- is consumed only by the approved internal route while remaining web-free, write-free, production-disabled, lab-exchange-free, and PHI-free.

The broader import boundary is documented in `docs/caseproof-lab-directory-import-boundary.md`; this policy contract must remain route-only and must not be imported by services, web clients, UI, writes, production enablement, lab exchange, or PHI behavior.

The implemented route uses this policy before any lab-directory store read and has route-level tests proving equivalent disabled, auth, active-account, spoofing, and DTO boundaries.

## Route Adoption Gate

The route implementation was unlocked by Tina's exact phrase:

```text
Approved: implement the read-only internal CaseProof lab directory API routes.
```

Approval for this pure policy contract and its internal route adoption does not approve web client/UI, writes, production enablement, lab exchange, public links, uploads/storage, AI/model calls, case packet behavior, missing-info behavior, routing-decision behavior, or PHI behavior.
