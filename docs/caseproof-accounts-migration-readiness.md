# CaseProof Accounts Migration Readiness

Generated: 2026-06-18

Status: owner-review package only. No SQL migrations, database schema changes, runtime routes, runtime services, UI, auth behavior, config parsing, feature flags, production preflight changes, PHI gate changes, public links, upload/storage behavior, image/file handling, AI execution, lab lookup, sending, external lab exchange, or production PHI behavior are created by this document.

No runtime routes are added or changed by this readiness package.

This package prepares the first possible CaseProof persistence migration for approval. It does not approve that migration. Codex must stop here until Tina explicitly approves a later schema-only migration slice.

## Phase-To-Filename Matrix

Use `NEXT_NUMBER` at implementation time after fetching `origin/main`; do not rely on this document for a fixed migration number.

| Phase | Candidate filename | Future tables | Status |
|---:|---|---|---|
| 1 | `NEXT_NUMBER_caseproof_accounts.sql` | `caseproof_accounts`, `caseproof_account_memberships` | Next candidate for owner approval only. |
| 2 | `NEXT_NUMBER_caseproof_lab_directory.sql` | `caseproof_lab_directory_entries` | Not approved. |
| 3 | `NEXT_NUMBER_caseproof_case_packets.sql` | `caseproof_case_packets`, `caseproof_case_packet_requirements` | Not approved. |
| 4 | `NEXT_NUMBER_caseproof_missing_info.sql` | `caseproof_missing_info_drafts` | Not approved. |
| 5 | `NEXT_NUMBER_caseproof_routing_decisions.sql` | `caseproof_routing_decisions` | Not approved. |

Phase 1 is accounts plus memberships only. It must not create lab directory, case packet, requirement, missing-info, routing, attachment, AI, public-link, send, route, config, seed, preflight, PHI gate, or production behavior.

## Proposed Phase 1 Table Design

### `caseproof_accounts`

Future columns:

- `id`
- `kind`
- `display_name`
- `environment`
- `synthetic`
- `status`
- `created_at`
- `updated_at`
- `deleted_at`

Controlled account kinds:

- `va_clinic`
- `doctor_office`
- `dental_lab`
- `demo`
- `platform_admin`

Controlled environments:

- `production`
- `demo`
- `test`

### `caseproof_account_memberships`

Future columns:

- `id`
- `account_id`
- `user_id`
- `role`
- `created_at`
- `updated_at`
- `deleted_at`

Controlled roles:

- `owner`
- `admin`
- `operator`
- `viewer`

## DB Invariants Required Before SQL Approval

- `kind` is required on every account.
- `environment` is required on every account.
- `synthetic` is required on every account.
- `status` is required on every account.
- `deleted_at` is included for soft delete without hard-removing audit context.
- Membership rows must reference an account with a database-level foreign key.
- Account/user/role uniqueness policy is defined before SQL approval.
- VA account kind cannot be changed silently by migration, upsert, import, restore, admin repair, or display-name edit.
- Demo/synthetic separation cannot be inferred from display name.
- Display name is never an authorization boundary.
- Account ID is the authorization boundary.
- Membership role is not an account kind and cannot reclassify an account.
- No Phase 1 table stores raw images, OCR dumps, notes, prompts, responses, file bytes, attachment names, credentialed URLs, access tokens, refresh tokens, passwords, public-link tokens, phone, email, physical address, date of birth, SSN, or full patient identifiers.
- Phase 1 data is account-scoped IDs and enums only, plus bounded display labels that are never identity proof.
- Audit, validation errors, logs, previews, and restore-drill proof are count/status/reason-code only and must not echo payloads.
- All timestamps are explicit and use the existing backend timestamp convention chosen in the migration slice.
- Restore drill count expectations are documented before any production migration window.
- Rollback plan is documented before SQL approval.
- CaseProof audit actions are not added in Phase 1 unless a separate append-only audit-action plan proves the latest constraint remains a strict superset of all earlier actions and contains no PHI-bearing action names.

## Restore Drill Expectations

The future migration slice must update restore-drill planning before production use. Expected proof should be metadata-only:

- count `caseproof_accounts` by `kind`, `environment`, `synthetic`, and `status`;
- count `caseproof_account_memberships` by role/status and account count only;
- never dump display names, user IDs, row payloads, logs, notes, tokens, URLs, or PHI-shaped values;
- record rollback/no-op behavior for a rehearsal database before production.

## Acceptance Criteria For The Actual Migration Slice

A later migration slice may start only after Tina explicitly approves the migration slice. That future slice must satisfy all of these:

- migration is schema-only;
- no runtime routes yet;
- no runtime writes yet;
- no UI yet;
- no auth behavior changes yet;
- no config parsing or feature flags yet;
- no seed of real accounts;
- synthetic test data only;
- restore drill updated;
- production preflight and PHI gate plan updated before production use;
- migration can be rolled back or safely no-op'd in rehearsal;
- full backend test suite passes;
- changed-line sensitive-pattern scan passes;
- no real PHI is inserted after migration.

## Stop Rule

After this readiness package lands, stop at the owner-review checkpoint. The next possible slice is only:

`Approved: create the schema-only CaseProof accounts migration.`

Without that explicit approval, do not create `NEXT_NUMBER_caseproof_accounts.sql` or any other CaseProof migration.
