# CaseProof Postgres Account Store Owner Review

Generated: 2026-06-19

Decision requested: approve or reject a future read-only Postgres account store implementation for CaseProof Phase 1 accounts and memberships.

This document is an owner-review checkpoint only. It does not create a Postgres store, route, runtime service, UI, auth change, config flag, production preflight change, PHI gate change, seed, storage behavior, lab lookup, AI call, public link, sending, SQL migration, or production PHI behavior.

## Proposed Future Scope

If approved later, the implementation slice may add a read-only Postgres store that implements:

- `getAccountById(accountId)`
- `listMembershipsForUser(userId)`
- `getMembership(accountId, userId)`

The future implementation must reuse the existing pure mappers, use explicit SQL column lists, filter soft-deleted and inactive rows, validate account ID/account kind/synthetic boundaries, and fail closed for ambiguous duplicate active memberships.

The future implementation must not add:

- create, update, delete, upsert, repair, or seed methods;
- runtime routes or route registration;
- service wiring in `app.ts`;
- UI;
- auth or OIDC behavior;
- production flag enablement;
- public or no-login links;
- external lab sending;
- uploads/storage;
- AI/model calls;
- lab directory tables;
- case packet tables;
- additional SQL migrations;
- production PHI behavior.

## Decision Checklist

- [ ] Approve read-only Postgres account store implementation?
- [ ] Confirm the implementation slice may only implement the existing read-only lookup surface: `getAccountById`, `listMembershipsForUser`, `getMembership`, and the compatibility alias `getMembershipForUser`?
- [ ] Confirm no routes or auth integration in the implementation slice?
- [ ] Confirm no write methods?
- [ ] Confirm no production flag enablement?
- [ ] Confirm existing pure mappers must be reused?
- [ ] Confirm duplicate active memberships must fail closed?
- [ ] Confirm Tina's VA account separation remains the top invariant?
- [ ] Confirm display name is never identity proof or permission input?
- [ ] Confirm account ID, account kind, and synthetic value must match membership rows?
- [ ] Confirm a selected account scope must not contain other account IDs?
- [ ] Confirm no PHI, OCR, notes, file bytes, image data, payloads, credentialed URLs, tokens, prompts, model responses, or free text can appear in outputs?
- [ ] Confirm Codex must stop unless the next instruction explicitly approves implementation?

## Stop Condition

Codex must stop here after this owner-review checkpoint. Do not create, wire, or enable any Postgres store writes, routes, UI, auth integration, config, preflight, seed, or production behavior unless Tina explicitly approves the exact next slice.

Approval for the next implementation slice must not be inferred from softer wording, prior approvals, or status summaries.

## Owner Questions To Answer Before Implementation

- Who is the implementation owner?
- Who is the reviewer for query shapes and account-boundary behavior?
- Should the first implementation live in `sync-backend/src/db/postgres.ts`, a separate CaseProof account store module, or a small adapter around the existing Postgres store?
- Should `getMembership(accountId, userId)` fail closed on multiple active rows even when roles differ?
- Should any role-selection behavior exist now, or should that wait for auth/account-scoped authorization design?
- Should any audit action land with read-only lookup failures, or should audit/logging wait for route/auth integration?
- Which synthetic database fixture proves VA, doctor-office, and dental-lab account separation?
- Which later approval will be required before any route consumes the store?

## Required Evidence Before Approval

- `docs/caseproof-postgres-account-store-plan.md` is reviewed.
- `docs/caseproof-account-store-contract.md` is reviewed.
- `docs/caseproof-account-store-memory-proof.md` is reviewed.
- Static docs tests pass.
- No Postgres account store implementation exists yet.
- No runtime route, UI, auth, config, preflight, PHI gate, write method, seed, SQL migration, or production behavior is present.
- The future SQL acceptance criteria explicitly say no `SELECT *`, explicit column lists only, deleted/inactive filters, account kind matching, synthetic matching, duplicate active memberships fail closed, and no PHI/payload output fields.

## Approval Phrase Required

Codex may not start the actual implementation unless Tina explicitly says:

`Approved: implement the read-only CaseProof Postgres account store.`

Any softer response should keep the loop at this owner-review checkpoint.
