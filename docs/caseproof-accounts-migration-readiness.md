# CaseProof Accounts Migration Readiness

Generated: 2026-06-18
Updated: 2026-06-19

Status: Phase 1 schema-only migration is approved and implemented as `018_caseproof_accounts.sql`. A later Phase 2 schema-only lab-directory migration is approved and implemented as `019_caseproof_lab_directory.sql`. These SQL migrations do not create runtime routes, runtime services, runtime writes, UI, auth behavior, lab-directory config parsing, feature flags, production preflight changes for lab-directory runtime, PHI gate changes for lab-directory runtime, public links, upload/storage behavior, image/file handling, AI execution, lab lookup, sending, external lab exchange, or production PHI behavior. A disabled `CASEPROOF_ACCOUNTS_ENABLED` config/preflight/PHI-gate guard exists, with no lab-directory runtime consumers.

No runtime routes are added or changed by this readiness package.

This package records the approved first CaseProof persistence migration and keeps all later runtime phases gated. Codex must stop before any later CaseProof runtime or schema slice unless Tina explicitly approves it.

## Phase-To-Filename Matrix

| Phase | Candidate filename | Future tables | Status |
|---:|---|---|---|
| 1 | `018_caseproof_accounts.sql` | `caseproof_accounts`, `caseproof_account_memberships` | Implemented as schema-only. |
| 2 | `019_caseproof_lab_directory.sql` | `caseproof_lab_directory_entries` | Implemented as schema-only. |
| 3 | `NEXT_NUMBER_caseproof_case_packets.sql` | `caseproof_case_packets`, `caseproof_case_packet_requirements` | Not approved. |
| 4 | `NEXT_NUMBER_caseproof_missing_info.sql` | `caseproof_missing_info_drafts` | Not approved. |
| 5 | `NEXT_NUMBER_caseproof_routing_decisions.sql` | `caseproof_routing_decisions` | Not approved. |

Phase 1 is accounts plus memberships only. The Phase 1 SQL migration does not create lab directory, case packet, requirement, missing-info, routing, attachment, AI, public-link, send, route, config, seed, preflight, PHI gate, or production behavior.

## Phase 1 Table Design

### `caseproof_accounts`

Columns:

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

Columns:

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

Controlled roles:

- `owner`
- `admin`
- `operator`
- `viewer`

Controlled membership statuses:

- `active`
- `inactive`
- `revoked`

## DB Invariants Captured By Phase 1 SQL

- `kind` is required on every account.
- `environment` is required on every account.
- `synthetic` is required on every account.
- `status` is required on every account.
- `deleted_at` is included for soft delete without hard-removing audit context.
- Membership rows must reference an account with a database-level foreign key.
- Membership rows carry `account_kind` and `synthetic` so the database foreign key can match the parent account boundary.
- Account/user/role uniqueness is enforced for active, non-deleted memberships.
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

The migration slice updates restore-drill planning before production use. Expected proof is metadata-only:

- count `caseproof_accounts`;
- count `caseproof_account_memberships`;
- never dump display names, user IDs, row payloads, logs, notes, tokens, URLs, or PHI-shaped values;
- record rollback/no-op behavior for a rehearsal database before production.

## Preflight Before Any Production Migration Window

- Run `npm run drill:db-restore -- --dry-run` first and review the printed command plan before any actual restore.
- Use only local, dev, test, staging, synthetic, or drill-marked source and restore databases until a separate production runbook is approved.
- Restore into an isolated target database, never the source database.
- Name the restore target clearly, for example with `restore_drill`, and set `RESTORE_ADMIN_DATABASE_URL` only to a safe maintenance database such as `postgres`, `template1`, or an explicitly marked drill database.
- Record the backup path outside the repository and document retention/disposal expectations for the backup artifact.
- Fill the restore-drill RPO, RTO, restore operator, verification operator, backup provider/tool, restore target database, snapshot or backup ID, related deploy commit, and Owner Signoff fields before any production migration window.
- Keep proof count-only: no display names, user IDs, patient identifiers, OCR, images, payloads, tokens, URLs, screenshots, dumps, or row bodies.

## Acceptance Criteria For The Actual Migration Slice

The approved Phase 1 migration satisfies these criteria:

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

After the Phase 1 migration lands, stop before any later CaseProof schema/runtime work unless Tina explicitly approves it. The Phase 2 lab-directory schema-only migration is now approved and implemented; without another exact approval, do not create a CaseProof case-packet, missing-info, routing, attachment, AI, public-link, route, config, seed, preflight, PHI gate, runtime, or production behavior change.
