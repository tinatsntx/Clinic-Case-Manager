# CaseProof Account Store Memory Proof

Generated: 2026-06-19

Status: test-only proof. `sync-backend/tests/helpers/memoryCaseProofAccountStore.ts` is a synthetic in-memory implementation of the read-only CaseProof account store contract for Vitest coverage only. It is not exported from `sync-backend/src/platform/index.ts`, is not imported by runtime code, and does not add Postgres queries, routes, UI, auth behavior, seeds, feature enablement, or production PHI behavior. Later approved slices added the separate read-only Postgres adapter and the disabled-by-default account-scope endpoint under `sync-backend/src`.

## Why This Exists

Phase 1 added accounts and memberships as schema, then Slice 17 defined a pure read-only store contract and row mappers. The memory proof exercises the lookup semantics before any real repository exists.

The proof answers these questions with synthetic rows:

- Can an active account be read by ID without exposing raw database rows?
- Can memberships be listed by user while deleted, inactive, revoked, mismatched, or invalid rows fail closed?
- Can a selected membership become exactly one `AccountScope`?
- Can Tina's VA-style account stay separate from doctor-office and dental-lab accounts owned by the same synthetic user?
- Can demo/synthetic memberships stay distinct from production-style memberships?
- Can duplicate active memberships fail closed deterministically until a future database uniqueness guarantee is implemented?

## Test-Only Boundary

The memory store lives under `sync-backend/tests/helpers` and is intentionally not part of the production platform barrel. It accepts only constructor-provided synthetic account and membership row fixtures. It performs no database I/O, network calls, file reads, writes, auth checks, route registration, model calls, uploads, storage access, seeds, or external lab behavior.

The helper uses the existing pure mappers:

- `mapCaseProofAccountRow`
- `mapCaseProofMembershipRow`
- `mapAccountRowsToAccountScope`

It does not duplicate validation rules. Invalid rows are ignored for lookup purposes so test fixtures fail closed instead of becoming runtime-like errors.

## Lookup Semantics Proven

- `getAccountById(accountId)` returns active, non-deleted mapped account records only.
- `listMembershipsForUser(userId)` returns active, non-deleted memberships only when their owning account is active and the account ID, account kind, and synthetic boundary match.
- `getMembership(accountId, userId)` returns one active membership for that account/user pair and fails closed with `null` when the active match is ambiguous.
- `getMembershipForUser(accountId, userId)` remains an alias for the previous contract name.
- `getAccountScope(accountId, userId)` is test-helper-only and returns one defensive-copy `AccountScope` only after the existing account/membership mapper accepts the pair.
- Unknown IDs and ambiguous duplicate active memberships return `null` or `[]`.
- Returned objects are frozen defensive copies.

## Account Switching Proof

`sync-backend/tests/platformAccountStoreMemory.test.ts` covers one synthetic user with separate synthetic memberships in:

- a VA clinic account;
- a doctor-office account;
- a dental-lab account.

The selected VA scope contains only the VA account ID, VA account kind, user ID, and membership role. It does not contain the doctor-office or lab account IDs, and it remains rejected by the account-comparison contract when compared as a commercial doctor-office scope.

Display names are deliberately treated as labels only. A VA row with a commercial-looking display name remains `va_clinic`; display text never changes identity.

## VA, Commercial, Demo, And Lab Separation

The proof keeps these boundaries explicit:

- VA account kind cannot be downgraded by display name.
- Doctor-office and dental-lab account kinds stay separate memberships.
- Demo accounts must remain synthetic.
- Synthetic demo memberships and production-style doctor-office memberships can be listed for the same synthetic test user without mixing their account IDs or synthetic metadata.
- Membership account kind and synthetic values must match the account row before scope creation.

## Intentionally Not Implemented

This proof does not implement:

- Postgres store methods;
- SQL queries or migrations;
- runtime store wiring;
- route registration;
- service wiring in `app.ts`;
- UI account switching;
- auth or OIDC account mapping;
- real account creation;
- seed data;
- production flag enablement;
- public or no-login links;
- external lab sending;
- uploads or storage;
- AI/model calls;
- lab directory tables;
- case packet tables;
- production PHI behavior.

## Next Gates Before Postgres

Before a real Postgres account store is implemented, a later owner-approved slice should document and test:

- exact read-only method names;
- explicit SQL column lists;
- no `SELECT *`;
- soft-delete and active-status predicates;
- deterministic duplicate handling until uniqueness is enforced by the database;
- account ID, account kind, synthetic, and role boundary checks;
- count-only audit/log behavior;
- no raw-row echoes;
- no PHI, credentials, tokens, OCR, file, image, note, payload, or free-text fields.
