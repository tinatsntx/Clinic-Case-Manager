# CaseProof Account Store Contract

Generated: 2026-06-19

Status: pure platform contract. This document and `sync-backend/src/platform/caseProofAccountStoreContract.ts` define read-only interfaces and mapper helpers for the Phase 1 CaseProof account tables. Later approved slices added a read-only Postgres adapter and a disabled-by-default internal account-scope endpoint that consumes only the read-only membership list; this contract module itself does not add routes, UI, auth behavior, config changes, preflight changes, PHI gate changes, account writes, seeds, or production behavior.

## Purpose

Phase 1 SQL created `caseproof_accounts` and `caseproof_account_memberships`. The store contract gives future slices a reviewed shape for reading those rows without letting the schema become an authorization system by accident.

The first interface is read-only:

- `getAccountById(accountId)`
- `listMembershipsForUser(userId)`
- `getMembership(accountId, userId)`
- `getMembershipForUser(accountId, userId)`

There are no create, update, delete, upsert, repair, route, auth, or Postgres store methods in this slice.

## Mapping Rules

- `caseproof_accounts.id` maps to `accountId`.
- `caseproof_accounts.kind` maps to `accountKind`.
- `caseproof_accounts.status` maps to `accountStatus`.
- `caseproof_accounts.environment` remains metadata only.
- `caseproof_accounts.display_name` maps to `displayName`, but display name is never identity proof.
- `caseproof_account_memberships.account_id` must match the account row before an `AccountScope` can exist.
- `caseproof_account_memberships.account_kind` must match the account row kind before an `AccountScope` can exist.
- `caseproof_account_memberships.synthetic` must match the account row synthetic value before an `AccountScope` can exist.
- Membership carries `account_kind` and `synthetic` so a future store can fail closed before labels, display text, or repair paths can reclassify an account.
- Soft-deleted accounts and memberships do not produce usable account scopes.
- Inactive, disabled, or revoked rows do not produce usable account scopes.
- Tina's VA account kind cannot be silently changed to `doctor_office`, `dental_lab`, `demo`, or `platform_admin`.
- Demo and synthetic state cannot be inferred from display name.
- Unknown enum values and invalid timestamps fail closed.

## Intentional Non-Implementation

This slice intentionally does not implement:

- Postgres queries or mappers in `sync-backend/src/db`;
- production memory store, seed data, fixture loading, or route handlers;
- account switching, account reads, account writes, auth integration, OIDC claim mapping, or role enforcement;
- production preflight or PHI gate changes;
- runtime use of `CASEPROOF_ACCOUNTS_ENABLED`;
- new SQL migrations;
- lab directory, case packet, missing-info, routing, attachment, AI, public-link, send, or external exchange behavior.

## Future Gates

The first approved runtime consumer, `GET /v1/caseproof/account-scopes`, proves:

- explicit column lists only;
- no `SELECT *`;
- soft-delete filtering;
- active-status filtering;
- account ID, account kind, synthetic, and membership role boundary tests;
- count-only audit/log behavior;
- no raw row payload echoes;
- no PHI, credential, token, OCR, file, image, or free-text fields.

A later test-only memory proof now lives in `sync-backend/tests/helpers/memoryCaseProofAccountStore.ts`. It is intentionally not exported by the production platform barrel and does not add runtime behavior.

Before any additional route, UI, or auth integration exists, a later slice must document:

- exact route manifest and disabled behavior;
- account-scoped authorization design;
- OIDC claim-to-account mapping;
- platform-admin scope;
- spoofed-header rejection;
- production preflight and PHI gate behavior;
- owner-approved scope.
