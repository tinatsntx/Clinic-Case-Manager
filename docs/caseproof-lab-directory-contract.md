# CaseProof Lab Directory Contract

Generated: 2026-06-18
Status: pure TypeScript contract and tests, with separately approved schema, disabled flag, read-only store, and disabled internal backend route layers. No web client/display, account switching, auth integration changes, writes, sending, uploads, storage, AI execution, lab onboarding flow, public links, lab exchange, production flag enablement, or production PHI behavior are implemented by this contract.

## Purpose

The lab directory contract distinguishes three lab identities for future CaseProof routing:

- verified CaseProof labs;
- unmanaged external labs;
- in-house labs.

This prepares future routing while keeping approved runtime layers read-only and disabled by default. Clinic Case Manager can eventually prepare a case for any lab. If the lab has a verified CaseProof account and routing policy allows it, future work can treat the lab as a seamless exchange candidate. If the lab does not have CaseProof, CCM can still prepare and track a manual packet. In-house labs remain internal.

## Directory Entry Kinds

`LabDirectoryEntryKind` mirrors the existing routing modes:

- `caseproof_lab`
- `unmanaged_lab`
- `in_house_lab`

`CaseProofLabVerificationStatus` values:

- `verified`
- `pending`
- `revoked`
- `not_applicable`

`LabConnectionStatus` values:

- `active`
- `inactive`
- `pending_invite`
- `blocked`
- `not_connected`

## Metadata-Only Entry

`LabDirectoryEntry` stores bounded, test-safe metadata:

- `labId`
- `displayName`
- `entryKind`
- `connectionStatus`
- `caseProofVerificationStatus`
- `owningAccountId`
- `linkedCaseProofAccountId`
- `createdByAccountId`
- `synthetic`

The `synthetic` flag keeps demo/test entries distinguishable from production entries.

Synthetic entries must not be routeable from production account kinds. Directory entries must also be created by the active source account before they can produce routeable decisions.

## Future Persistence Readiness

`docs/caseproof-lab-directory-migration-readiness.md` and `docs/caseproof-lab-directory-migration-owner-review.md` define the owner-review package for the approved schema-only migration. The migration identity is:

```text
019_caseproof_lab_directory.sql
```

The table is:

```text
caseproof_lab_directory_entries
```

That package now records the approved SQL. It documents the columns `id`, `created_by_account_id`, `entry_kind`, `display_name`, `connection_status`, `caseproof_verification_status`, `owning_account_id`, `linked_caseproof_account_id`, `synthetic`, `created_at`, `updated_at`, and `deleted_at`, plus the constraint expectations that display names are never identity, CaseProof labs require linked account identity and non-`not_applicable` verification status, non-CaseProof entries must use `not_applicable` verification and cannot link CaseProof accounts, in-house labs require owning account identity, external labs must not use in-house ownership, blank names fail, synthetic state is explicit, soft delete is present, and display names are not globally unique.

The required future approval phrase is:

```text
Approved: create the schema-only CaseProof migration 019_caseproof_lab_directory.sql for tables caseproof_lab_directory_entries, with no runtime routes, writes, UI, production enablement, or PHI behavior.
```

Tina provided that exact identifier-bearing approval before the schema-only migration was created. Disabled flag, read-only store, disabled internal API route, and read-only Settings web display approvals were recorded separately; acceptance smoke, production enablement, and exchange layers remain separately blocked.

## Future Persistence Row Mapper

Slice 37 adds `sync-backend/src/platform/labDirectoryPersistenceContract.ts` and `docs/caseproof-lab-directory-persistence-contract.md` as pure future-row mapper preparation only.

The mapper contract mirrors the `caseproof_lab_directory_entries` row shape, converts snake-case rows into the existing `LabDirectoryEntry` shape, and reuses the current lab-directory validation/selection helpers. It adds no Postgres store implementation, routes, service wiring, UI, runtime reads or writes, config changes, production enablement, or PHI behavior.

The mapper treats `display_name` as required display text only. It never lets display names prove verified CaseProof identity. Soft-deleted rows are never active, and only active, verified, linked, non-deleted CaseProof lab rows can become seamless exchange candidates.

## Identity Rules

`displayName` is never trusted identity. It exists for human-readable display only and must not prove that a lab is a verified CaseProof lab.

Current `CDLCaseRecord.labName` should map only to an unmanaged display candidate unless future verified directory data explicitly says otherwise.

CaseProof labs require:

- `entryKind: caseproof_lab`
- `connectionStatus: active`
- `caseProofVerificationStatus: verified`
- `linkedCaseProofAccountId` present

Without those, a lab can never be a seamless exchange candidate.

`caseproofEnabled` in the generated routing target is true only for active, verified, account-backed CaseProof labs. Pending, revoked, blocked, inactive, and account-missing entries remain disabled.

Unmanaged labs:

- can be manually selected for packet generation;
- are never seamless exchange candidates;
- do not have linked CaseProof account identity.

In-house labs:

- require `owningAccountId`;
- stay internal to the owning account;
- must not be treated as external CaseProof exchange targets.

Revoked, blocked, inactive, pending, and not-connected entries fail closed for seamless exchange.

## Account And Packet Boundaries

A directory entry alone does not override:

- account isolation;
- VA/commercial separation;
- demo/production separation;
- packet completeness;
- human review requirements;
- routing policy.

`evaluateLabDirectoryRouting` converts directory metadata into the existing `LabRoutingTarget` contract and delegates exchange policy to the existing lab routing helper. VA source accounts remain conservative unless the caller explicitly passes owner-approved external exchange policy.

The routing evaluation exposes `entryValid` only for structural directory validity. It is not an authorization bit. Callers must use `manualSelectable`, `seamlessExchangeCandidate`, and `routingDecision.exchangeEligible` for future action decisions.

## What Is Intentionally Not Implemented

This slice does not add:

- runtime routes or services;
- database migrations;
- UI changes;
- auth or permission changes;
- feature flags;
- public/no-login links;
- email, SMS, portal, or external lab sending;
- attachment or photo handling;
- image or file storage;
- AI execution or model calls;
- verified lab onboarding;
- real lab lookup;
- production PHI behavior;
- changes to existing CDL case records, logs, routes, tables, or labels.

## Future Runtime Gates

Before real lab exchange can run, the project needs:

- owner approval;
- account isolation review;
- verified lab onboarding contract;
- PHI gate and retention policy;
- audit policy;
- BAA/vendor posture;
- attachment/photo contract;
- rollback plan;
- synthetic smoke tests.

Until those gates exist, this module remains an unwired directory contract.
