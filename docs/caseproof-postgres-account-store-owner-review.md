# CaseProof Postgres Account Store Owner Review

Generated: 2026-06-19

Decision recorded: Tina approved the read-only Postgres account store implementation for CaseProof Phase 1 accounts and memberships on 2026-06-19.

This document is the owner-review record for the initially unwired adapter in `sync-backend/src/platform/caseProofPostgresAccountStore.ts`. The original adapter approval did not create or allow a route, runtime service wiring, UI, auth change, config flag, production preflight change, PHI gate change, seed, storage behavior, lab lookup, AI call, public link, sending, SQL migration, or production PHI behavior. A later separate owner approval allows only the disabled-by-default read-only account-scope endpoint to consume this adapter.

## Approved Scope

The implementation slice may add only a read-only Postgres store that implements:

- `getAccountById(accountId)`
- `listMembershipsForUser(userId)`
- `getMembership(accountId, userId)`

The implementation must reuse the existing pure mappers, use explicit SQL column lists, filter soft-deleted and inactive rows, validate account ID/account kind/synthetic boundaries, and fail closed for ambiguous duplicate active memberships.

The implementation must not add:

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

- [x] Approve read-only Postgres account store implementation?
- [x] Confirm the implementation slice may only implement the existing read-only lookup surface: `getAccountById`, `listMembershipsForUser`, `getMembership`, and the compatibility alias `getMembershipForUser`?
- [x] Confirm no routes or auth integration in the implementation slice?
- [x] Confirm no write methods?
- [x] Confirm no production flag enablement?
- [x] Confirm existing pure mappers must be reused?
- [x] Confirm duplicate active memberships must fail closed?
- [x] Confirm Tina's VA account separation remains the top invariant?
- [x] Confirm display name is never identity proof or permission input?
- [x] Confirm account ID, account kind, and synthetic value must match membership rows?
- [x] Confirm a selected account scope must not contain other account IDs?
- [x] Confirm no PHI, OCR, notes, file bytes, image data, payloads, credentialed URLs, tokens, prompts, model responses, or free text can appear in outputs?
- [x] Confirm Codex must stop before any later route, auth, write, UI, seed, flag, production, or PHI behavior?

## Stop Condition

The read-only Postgres account store adapter may exist after this checkpoint. A later exact approval now covers the disabled read-only account-scope endpoint. Codex must still stop before any later writes, UI, auth integration changes, config changes, preflight changes, seed, flag enablement, SQL migration, public link, upload/storage, AI/model call, sending, lab lookup, production behavior, or PHI behavior unless Tina explicitly approves that exact next slice.

Approval for this adapter does not imply approval for any runtime consumer.

## Owner Questions Answered For This Slice

- Implementation owner: Codex, under Tina's approved narrow scope.
- Query-shape/account-boundary reviewer: test coverage in `sync-backend/tests/platformPostgresAccountStore.test.ts` plus existing pure mapper tests.
- Location: separate module `sync-backend/src/platform/caseProofPostgresAccountStore.ts`, not `app.ts`, routes, auth, config, seeds, or production gates.
- `getMembership(accountId, userId)` fails closed on multiple active rows even when roles differ.
- No role-selection behavior exists in this slice.
- No audit action lands in this slice; audit/logging waits for a later route/auth integration approval.
- Synthetic tests cover VA, doctor-office, and dental-lab account separation.
- A separate later approval is required before any additional route, auth path, or runtime service consumes the store.

## Required Evidence After Implementation

- `docs/caseproof-postgres-account-store-plan.md` is reviewed.
- `docs/caseproof-account-store-contract.md` is reviewed.
- `docs/caseproof-account-store-memory-proof.md` is reviewed.
- Static docs tests pass.
- `sync-backend/tests/platformPostgresAccountStore.test.ts` passes.
- The Postgres account store implementation remains read-only and is consumed only by the separately approved disabled account-scope endpoint.
- No UI, auth integration change, config change, preflight change, PHI gate change, write method, seed, SQL migration, or production behavior is present.
- The SQL acceptance criteria and tests explicitly say no `SELECT *`, explicit column lists only, deleted/inactive filters, account kind matching, synthetic matching, duplicate active memberships fail closed, and no PHI/payload output fields.

## Historical Approval Phrase

The checkpoint originally required this exact implementation approval phrase:

`Approved: implement the read-only CaseProof Postgres account store.`

Tina later approved the same narrow implementation scope directly in Codex by naming the read-only CaseProof Postgres account store implementation and enumerating the allowed-only scope.
