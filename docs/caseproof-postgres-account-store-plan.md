# CaseProof Postgres Account Store Plan

Generated: 2026-06-19

Status: planning only. This document describes a future read-only Postgres account store implementation, but this slice does not add Postgres store code, routes, route registration, auth integration, UI, write methods, config changes, production enablement, seeds, additional SQL migrations, or PHI behavior.

## Purpose

Phase 1 created `caseproof_accounts` and `caseproof_account_memberships`. The pure account store contract and test-only memory proof now define lookup semantics. The next implementation step still needs an owner checkpoint before any database reads are added.

This plan records the intended query shapes, result mapping rules, duplicate handling, and account-boundary safeguards for that future read-only implementation.

## Future Read-Only Store Methods

The future Postgres store may implement only these read-only methods:

- `getAccountById(accountId)`
- `listMembershipsForUser(userId)`
- `getMembership(accountId, userId)`

The future implementation must remain read-only only. It must not add create, update, delete, upsert, repair, seed, auth integration, route integration, UI, production enablement, or write behavior.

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

The future implementation must reuse `mapCaseProofMembershipRow` and `mapAccountRowsToAccountScope`. It must not duplicate validation logic. Returned memberships must be defensive copies and must not contain account display names, raw rows, PHI, payloads, credentials, OCR, file data, image data, notes, or free text.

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

The future implementation must return exactly one mapped membership or `null`. If more than one active membership row is observed for the same account/user lookup, the store must fail closed and return `null`; it must not silently choose a row.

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

Important implication: migration 018 prevents some duplicate active memberships, but it does not guarantee one active membership per account/user across roles. The future Postgres read layer must still fail closed on ambiguity.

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

The future implementation must reuse existing pure mappers from `sync-backend/src/platform/caseProofAccountStoreContract.ts`:

- `mapCaseProofAccountRow`
- `mapCaseProofMembershipRow`
- `mapAccountRowsToAccountScope`
- `isDeletedAccountRow`
- `isActiveMembershipRow`
- `assertAccountKindStable`

The Postgres store must not pass through raw rows. It must normalize timestamps through the existing mappers and return only the fields defined by `CaseProofAccountRecord`, `CaseProofAccountMembershipRecord`, or `AccountScope`.

## Tests Required For Future Implementation

A future implementation slice must add tests proving:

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
- no runtime route behavior is added;
- no auth behavior is added;
- no write methods are added.

## Explicit Non-Enablement

This plan does not approve or implement:

- Postgres account store code;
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
- additional SQL migrations;
- production PHI behavior.
