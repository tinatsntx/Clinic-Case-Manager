# CaseProof Postgres Account Store Plan

Generated: 2026-06-19

Status: approved and initially implemented as an unwired read-only adapter in `sync-backend/src/platform/caseProofPostgresAccountStore.ts`. That slice added Postgres read queries only; it did not add routes, route registration, auth integration, UI, write methods, config changes, production enablement, seeds, additional SQL migrations, or PHI behavior. A later owner-approved endpoint slice wires this adapter only to the disabled-by-default read-only `GET /v1/caseproof/account-scopes` endpoint.

## Purpose

Phase 1 created `caseproof_accounts` and `caseproof_account_memberships`. The pure account store contract and test-only memory proof define lookup semantics. Tina approved the narrow read-only Postgres account store slice on 2026-06-19 with explicit scope limits.

This plan records the implemented query shapes, result mapping rules, duplicate handling, and account-boundary safeguards for the read-only adapter.

The adapter began as not runtime active. After the separate account-scope endpoint approval, it is imported only by app startup to support the disabled-by-default internal account-scope route. It remains outside auth modules, broad route surfaces, write services, and the platform barrel export. No account route or account switching UI exists.

## Approved Read-Only Store Methods

The Postgres store implements only these read-only methods:

- `getAccountById(accountId)`
- `listMembershipsForUser(userId)`
- `getMembership(accountId, userId)`

The implementation remains read-only only. It must not add create, update, delete, upsert, repair, seed, auth integration, route integration, UI, production enablement, or write behavior.

## Future Query Shapes

The examples below are pseudocode and predicate contracts, not implementation.

### `getAccountById(accountId)`

The query must select an explicit column list from `caseproof_accounts`. It must not use `SELECT *`.

Required predicates:

```sql
id = $1
deleted_at IS NULL
status = 'active'
```

Expected explicit columns:

- `id`
- `kind`
- `display_name`
- `environment`
- `synthetic`
- `status`
- `created_at`
- `updated_at`
- `deleted_at`

The row must be mapped through `mapCaseProofAccountRow`. The store must return `null` for missing, deleted, inactive, disabled, invalid, or ambiguous rows.

### `listMembershipsForUser(userId)`

The query must select an explicit column list from `caseproof_account_memberships` and validate each membership against its parent `caseproof_accounts` row. It may use a join or two-step lookup, but the validated address must be the one used for the result.

Required predicates and validations:

```sql
membership.user_id = $1
membership.deleted_at IS NULL
membership.status = 'active'
account.deleted_at IS NULL
account.status = 'active'
membership.account_id = account.id
membership.account_kind = account.kind
membership.synthetic = account.synthetic
```

Expected membership columns:

- `id`
- `account_id`
- `account_kind`
- `synthetic`
- `user_id`
- `role`
- `status`
- `created_at`
- `updated_at`
- `deleted_at`

Expected account columns for boundary validation:

- `id`
- `kind`
- `display_name`
- `environment`
- `synthetic`
- `status`
- `created_at`
- `updated_at`
- `deleted_at`

The implementation must reuse `mapCaseProofMembershipRow` and `mapAccountRowsToAccountScope`. It must not duplicate validation logic. Returned memberships must be defensive copies and must not contain account display names, raw rows, PHI, payloads, credentials, OCR, file data, image data, notes, or free text.

### `getMembership(accountId, userId)`

The query must select an explicit column list and validate the membership against its parent account before returning a result.

Required predicates and validations:

```sql
membership.account_id = $1
membership.user_id = $2
membership.deleted_at IS NULL
membership.status = 'active'
account.deleted_at IS NULL
account.status = 'active'
membership.account_id = account.id
membership.account_kind = account.kind
membership.synthetic = account.synthetic
```

The implementation must return exactly one mapped membership or `null`. If more than one active membership row is observed for the same account/user lookup, the store must fail closed and return `null`; it must not silently choose a row.

## Migration 018 Realities

`caseproof_accounts` already has:

- `id` primary key;
- allowed kinds: `va_clinic`, `doctor_office`, `dental_lab`, `demo`, `platform_admin`;
- allowed environments: `production`, `demo`, `test`;
- `status` in `active`, `inactive`, `disabled`;
- `deleted_at` for soft delete;
- `UNIQUE (id, kind, synthetic)`;
- checks that keep demo/synthetic and active/deleted state consistent.

`caseproof_account_memberships` already has:

- `id` primary key;
- foreign key on `(account_id, account_kind, synthetic)` back to `caseproof_accounts`;
- `role` in `owner`, `admin`, `operator`, `viewer`;
- `status` in `active`, `inactive`, `revoked`;
- soft-delete support via `deleted_at`;
- unique active index only on `(account_id, user_id, role)`.

Important implication: migration 018 prevents some duplicate active memberships, but it does not guarantee one active membership per account/user across roles. The Postgres read layer must still fail closed on ambiguity.

## Duplicate Membership Behavior

Duplicate active membership rows for the same account/user/role should be impossible by database constraint. Because Phase 1 also permits role-specific membership rows, the future store must still treat multiple active rows for the same account/user lookup as ambiguous unless a later owner-approved role-selection design exists.

If duplicates or ambiguous active memberships are ever observed:

- fail closed;
- return `null` from `getMembership`;
- omit that account from `listMembershipsForUser`;
- do not silently choose the newest row;
- do not infer a role from display name or account label;
- add count-only audit/log evidence only in a later approved runtime slice.

## Account Boundary Safeguards

- Account ID is the boundary.
- Display name is never identity.
- Account kind must match membership account kind.
- Synthetic value must match.
- Tina's VA account kind must never be downgraded to doctor office.
- Demo/synthetic account switching must remain explicit.
- One user may have multiple memberships across separate accounts.
- Selecting one account scope must not include other account IDs.
- The selected `AccountScope` must contain exactly `accountId`, `accountKind`, `userId`, and `membershipRole`.
- VA, doctor-office, dental-lab, demo, and platform-admin account kinds must remain explicit enum values.
- Unknown account kind, unknown role, invalid timestamps, soft-deleted rows, inactive rows, revoked memberships, and mismatched parent account rows must fail closed.

## Result Mapping

The implementation must reuse existing pure mappers from `sync-backend/src/platform/caseProofAccountStoreContract.ts`:

- `mapCaseProofAccountRow`
- `mapCaseProofMembershipRow`
- `mapAccountRowsToAccountScope`
- `isDeletedAccountRow`
- `isActiveMembershipRow`
- `assertAccountKindStable`

The Postgres store must not pass through raw rows. It must normalize timestamps through the existing mappers and return only the fields defined by `CaseProofAccountRecord`, `CaseProofAccountMembershipRecord`, or `AccountScope`.

## Implementation Tests

`sync-backend/tests/platformPostgresAccountStore.test.ts` proves:

- query excludes deleted account;
- query excludes deleted membership;
- query excludes inactive account;
- query excludes inactive or revoked membership;
- query excludes account kind mismatch;
- query excludes synthetic mismatch;
- duplicate active memberships fail closed;
- user with VA, doctor-office, and dental-lab memberships returns separate memberships;
- selected scope contains exactly accountId, accountKind, userId, membershipRole;
- no display name in `AccountScope`;
- no PHI/payload fields in outputs;
- explicit SQL column lists are used;
- `SELECT *` is not used;
- the store slice itself added no runtime route behavior;
- the later approved account-scope endpoint returns only minimized scope fields;
- no auth behavior is added;
- no write methods are added.

`sync-backend/tests/caseproofPostgresAccountStoreBoundary.test.ts` is a static, side-effect-free boundary guard. It reads source files as text and proves:

- the Postgres adapter file exists;
- only `sync-backend/src/app.ts` imports and constructs `PostgresCaseProofAccountStore`;
- only `sync-backend/src/routes/caseProofAccountScopes.ts` registers `/v1/caseproof/account-scopes`;
- no `/v1/case-proof`, `caseproof/accounts`, or `case-proof/accounts` route exists;
- `CASEPROOF_ACCOUNTS_ENABLED` still defaults false and is required false by production preflight and the PHI gate;
- the adapter has no write-style methods or write SQL;
- the adapter does not use `SELECT *`;
- the adapter references only `caseproof_accounts` and `caseproof_account_memberships`;
- the platform barrel does not export the unwired Postgres adapter or create runtime imports.

## Explicit Non-Enablement

This store implementation did not approve or implement:

- route registration beyond the separately approved account-scope endpoint;
- service wiring beyond app startup construction for the separately approved account-scope endpoint;
- UI account switching;
- account routes or account switching routes;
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
- additional SQL migrations;
- production PHI behavior.

The separately owner-approved runtime step after this store slice is the read-only internal account-scope endpoint. The next owner-gated steps remain account-scoped case authorization, UI account switching, writes, lab exchange, attachments, AI runtime behavior, production flag enablement, and production PHI behavior.
