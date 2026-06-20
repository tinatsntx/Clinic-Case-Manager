# CaseProof Routing Decision Contract

Generated: 2026-06-18
Status: pure TypeScript contract and tests only. No routes, services, UI, migrations, auth changes, feature flags, public links, sending, uploads, storage, AI execution, lab onboarding, real lab lookup, or production PHI behavior are implemented.

## Purpose

The routing decision contract combines four existing pure contracts:

- account scope;
- lab directory entry;
- CasePacket;
- CaseProof packet review and missing-info draft result.

It answers one future product question without executing any runtime action:

```text
For this clinic account, this lab, and this packet, what future action would be allowed?
```

Slice 49 adopts the shared test-only synthetic lab-directory fixture builders in
`sync-backend/tests/platformCaseProofRoutingDecision.test.ts`. The routing tests
now derive lab entries by mapping synthetic persistence rows through the existing
pure lab-directory row mapper before exercising routing decisions. This keeps the
routing decision contract pure and unwired while reducing ad hoc lab-directory
test data.

Slice 50 adds `docs/caseproof-lab-directory-import-boundary.md` and
`sync-backend/tests/caseproofLabDirectoryImportBoundary.test.ts` so fixture
imports stay test-only. Routing tests may derive lab entries through the pure row
mapper, but fixture imports remain forbidden in runtime and seed paths, and the
routing contract remains unwired.

## Decision Statuses

`CaseProofRoutingDecisionStatus` is controlled:

- `blocked`
- `manual_packet_only`
- `draft_missing_info`
- `seamless_exchange_candidate`
- `in_house_internal`
- `human_review_required`

`seamless_exchange_candidate` is only a candidate state. It is not sending, approval, production release, or acceptance by a lab.

## Invariants

Every decision keeps:

- `humanReviewRequired: true`
- `autonomousSendAllowed: false`
- `productionApprovalAllowed: false`

The decision helper never sends, stores, uploads, emails, texts, creates portal links, invokes AI, or changes existing CDL records.

## Conservative Precedence

The helper applies conservative precedence:

1. Invalid account, lab directory, packet, or template input returns `blocked`.
2. Account-scope and identity mismatches return `blocked`.
3. Demo accounts cannot use non-synthetic directory entries, and production account kinds cannot use synthetic entries.
4. Directory blockers such as unverified labs, inactive/blocked labs, synthetic production entries, foreign-created entries, and unapproved VA external exchange return `blocked`.
5. In-house labs return `in_house_internal` only when owned by the source account and are never external exchange targets.
6. Missing required packet information returns `draft_missing_info` when a draft is available.
7. Verified CaseProof labs with complete packets return `seamless_exchange_candidate`.
8. Unmanaged labs with complete packets return `manual_packet_only`.
9. Unmanaged pending-invite cases return `human_review_required` until a human resolves the directory state.

## Boundary Between Concepts

Completeness, routing eligibility, and production approval are separate:

- packet review can say required information appears ready for human review;
- lab directory can say a lab is a verified CaseProof candidate;
- routing can say exchange policy is eligible;
- no contract in this slice can approve production or send a case.

## Reason Codes

Reason codes are controlled and non-PHI. They are meant for future workflow queues and tests, not for patient-facing text.

Examples:

- `invalid_account_scope`
- `invalid_lab_directory_entry`
- `invalid_case_packet`
- `account_scope_blocked`
- `va_external_exchange_not_approved`
- `lab_not_connected`
- `lab_not_verified_caseproof`
- `unmanaged_lab_manual_only`
- `in_house_lab_internal_only`
- `packet_missing_required_info`
- `missing_info_draft_available`
- `packet_ready_for_human_review`
- `seamless_exchange_candidate`
- `human_review_required`
- `autonomous_send_forbidden`
- `production_approval_forbidden`

## What Is Intentionally Not Implemented

This slice does not add:

- runtime routes or services;
- database migrations;
- UI changes;
- auth or permission changes;
- feature flags;
- public/no-login links;
- external lab sending;
- email, SMS, or portal messaging;
- attachment or photo handling;
- image or file storage;
- AI execution or model calls;
- verified lab onboarding;
- real lab lookup;
- production PHI behavior;
- changes to existing CDL case records, logs, routes, tables, or UI labels.

## Future Runtime Gates

Before any real sending or exchange can run, the project needs:

- owner approval;
- account isolation review;
- PHI gate and retention policy;
- verified lab onboarding;
- audit policy;
- BAA/vendor posture;
- attachment/photo contract;
- human-review UI;
- rollback plan;
- synthetic smoke tests.

Until those gates exist, this module remains an unwired decision contract.
