# CaseProof Production Migration Execution Plan

Generated: 2026-06-19

Status: production execution remains closed. The shared migration runner and migrations 037-038 are implemented for local and isolated synthetic verification, and the shared production Blueprint now restores steady-state `RUN_MIGRATIONS_ON_START=false`. This plan does not run a production migration, set migration approval variables, enable production feature flags, seed production data, or create PHI behavior.

## Purpose

CaseProof schema-only migrations still need a separate production execution gate before they can run against a production PHI database. Schema-only work can affect recovery, deployment timing, rollback safety, and table-count proof even when no route or UI is enabled.

This plan defines the future runbook requirements for an approved one-off production migration window. It is not approval to run that window.

## Migration Runner Safety

The repository migration runner now:

- accepts only a contiguous `NNN_name.sql` sequence;
- normalizes line endings before calculating a cross-platform SHA-256 receipt;
- acquires one PostgreSQL session advisory lock across ledger inspection and every migration transaction;
- creates an append-only `ccm_schema_migrations` ledger outside the numbered migration sequence;
- validates the ledger's exact columns, named constraints, enabled row-mutation and truncate triggers, and trigger function before reading or writing receipts;
- records each migration and its checksum in the same transaction as its SQL;
- skips only migrations whose filename, version, and checksum exactly match the ledger;
- fails closed on checksum drift, renamed or removed files, malformed rows, sequence gaps, or duplicate versions;
- returns safe phase/file errors without printing SQL or database details.

On the first controlled run against a database that predates the ledger, the runner replays the current rerunnable migration sequence under the advisory lock and records each successful receipt. It does not blindly baseline or mark files applied without executing them. Production still requires the separate bounded window, backup/restore evidence, exact migration list, and post-window verification below.

Local real-Postgres proof on 2026-08-22 first built the exact 36-file legacy schema without a ledger, inserted one synthetic case row, adopted the ledger by replaying the rerunnable sequence, preserved that row, and made the next run a verified no-op. Separate checks rejected ledger update, delete, and truncate operations and made a competing runner wait on the session advisory lock. Migration `037_caseproof_account_membership_active_scope.sql` fails closed if any account/user pair already has multiple active memberships and adds database-enforced one-active-membership scope without deleting or choosing a role. Its synthetic rehearsal proves historical inactive/revoked rows, cross-account membership, reactivation conflict, and concurrent competing inserts. Migration `038_caseproof_synthetic_vision_asset_acceptance.sql` then applies to the isolated synthetic database, produces the exact 38-receipt ledger, preserves a clean empty acceptance table, replays as a no-op, and passes schema-catalog, failed-transaction rollback, backup/restore, and restored-smoke proof. This is local synthetic engineering evidence only, not a production migration run.

Web Sync CI repeats the real-Postgres no-op migration run, verifies all 38 receipts, proves update/delete/truncate guards, and rehearses the active-membership and asset-acceptance schema invariants inside the isolated synthetic-staging job. It does not target or authorize production.

The append-only trigger protects ordinary SQL mutation. The migration database role still owns these control objects and can alter them, so operational immutability also depends on the bounded migration window, least-privilege credential handling, and post-run ledger verification; the trigger is not a substitute for those controls.

## Current Production Migration Boundary

The CaseProof SQL migrations currently present are:

- `018_caseproof_accounts.sql`
- `019_caseproof_lab_directory.sql`
- `020_caseproof_external_exchange_drafts.sql`
- `022_caseproof_synthetic_trial_onboarding_progress.sql`
- `023_caseproof_synthetic_trial_case_summaries.sql`
- `031_caseproof_synthetic_trial_follow_up_retests.sql`
- `032_caseproof_synthetic_trial_observation_context.sql`
- `037_caseproof_account_membership_active_scope.sql`
- `038_caseproof_synthetic_vision_asset_acceptance.sql`

The CaseProof tables currently present in the bounded repository catalog include:

- `caseproof_accounts`
- `caseproof_account_memberships`
- `caseproof_lab_directory_entries`
- `caseproof_external_exchange_drafts`
- `caseproof_synthetic_trial_onboarding_progress`
- `caseproof_synthetic_trial_case_summaries`
- `caseproof_synthetic_trial_observations`
- `caseproof_synthetic_trial_follow_up_retests`
- `caseproof_synthetic_vision_asset_acceptances`

`022_caseproof_synthetic_trial_onboarding_progress.sql`, `023_caseproof_synthetic_trial_case_summaries.sql`, `031_caseproof_synthetic_trial_follow_up_retests.sql`, and `032_caseproof_synthetic_trial_observation_context.sql` are authorized only as local/test/dev/synthetic-staging capabilities under production-forbidden runtime gates. This plan does not assert that any has run in production and does not approve running any of them or any later CaseProof migration in production.

Migration 031 supports exactly one server-authoritative in-place retest after a non-empty initial fixed observation. The accepted participant repeats `Setup -> Review -> Report-Back -> Readout`, the owner compares `resolved`, `repeated`, or `new` fixed categories, and a server-only `completed_at` marker enforces the two-attempt limit. It is facilitated internal synthetic usability capability, not independent outside-lab validation.

Migration 032 adds only the constrained Facilitated Session Context to existing synthetic observation/retest metadata. Its repository presence is not production approval and does not prove participant identity, independent completion, or outside-lab validation.

Migration 038 adds one immutable synthetic-only asset-set acceptance receipt per account and fixture-set version. It stores a server-derived manifest digest, aggregate fixed assessment counts, a fixed outcome, and explicit non-production/non-validation boundaries. It stores no images, per-image choices, identity, notes, free text, packet decisions, or AI output. Its repository presence is not production approval and cannot establish unfamiliar-user or outside-lab validation.

For the avoidance of doubt, this plan does not approve running it or any later CaseProof migration in production.

## One-Off Production Window Policy

Any future CaseProof production migration execution must be a bounded deploy-window event, not a steady-state setting.

The future runbook must record:

- exact target environment and database class;
- exact migration IDs and filenames;
- exact tables expected before and after the run;
- approved start and end window;
- approving owner;
- rollback owner;
- support owner;
- backup or snapshot identifier stored outside the repository;
- restore-drill or restore-snapshot evidence appropriate for the environment;
- pre-window production preflight command and expected PASS result;
- pre-window PHI gate command and expected PASS result;
- expected migration command or deploy mechanism;
- post-window schema and table-count verification;
- abort criteria;
- rollback or forward-fix procedure;
- proof that `RUN_MIGRATIONS_ON_START=false` after the window;
- proof that automatic migration approval variables are cleared after the window.

The only acceptable use of `RUN_MIGRATIONS_ON_START=true`, `ALLOW_AUTO_MIGRATIONS=true`, or `PHI_AUTO_MIGRATIONS_APPROVED_FOR_THIS_DEPLOY=true` is inside the exact owner-approved production migration window when the existing migration gate pattern requires those acknowledgements.

Steady state after the window must be `RUN_MIGRATIONS_ON_START=false`. Schema migration approval is separate from runtime feature flag approval.

## Restore And Rollback Evidence

Production execution proof must remain metadata-only:

- migration filenames and status;
- table names;
- row counts by table;
- schema version or migration ledger state;
- exact ledger filename/checksum match count without printing SQL;
- restore RPO/RTO notes;
- owner names or roles;
- PASS/FAIL command summaries.

Production execution proof must not include display names, user IDs, patient identifiers, OCR, images, notes, prompts, responses, file bytes, credentialed URLs, tokens, JWTs, raw request payloads, screenshots, database dumps, or row bodies.

Abort criteria must include:

- missing owner approval;
- migration filename mismatch;
- target environment mismatch;
- missing backup or snapshot proof;
- failed restore-drill or restore-snapshot prerequisite;
- failed production preflight or PHI gate;
- unexpected CaseProof migration file;
- unexpected table or column outside the approved schema-only slice;
- route, UI, auth, runtime read/write, seed, feature-flag, production flag, or PHI behavior change in the same deploy.

Rollback must be documented before the window. Drop-based rollback is only acceptable before runtime enablement and only when the exact schema-only migration plan says the tables are droppable without data loss outside the approved scope.

## Explicit Non-Approval

This design does not approve:

- a production migration run;
- any additional CaseProof SQL migration;
- production data entry;
- runtime account writes;
- runtime account-scoped authorization;
- account-scoped case filtering;
- additional routes;
- web UI changes;
- config or environment changes;
- feature flag enablement;
- seed data;
- public/no-login links;
- attachments/photos;
- AI/model calls;
- external lab exchange;
- production PHI behavior.

## Future Approval Language

Future production migration execution requires a separate constraint-bearing approval phrase that names the target environment/database, exact migration files, and approved time window in Tina's approval message itself:

```text
Approved: execute the CaseProof production migration window for <environment/database> using migrations <exact migration filenames> during <approved start/end window>, with RUN_MIGRATIONS_ON_START and migration approval variables cleared afterward, and with no runtime routes, runtime writes, UI, production flag enablement, or PHI behavior enabled.
```

The placeholders must be replaced with concrete identifiers in the approval message. An approval that keeps placeholders, says only "the runbook", omits the environment/database, omits migration filenames, or omits the window is insufficient.

This plan does not approve that future production migration execution. It only defines the guardrails.
