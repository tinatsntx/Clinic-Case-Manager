# CaseProof Future Schema Migration Plan

Generated: 2026-06-19

Status: implemented for local, test, development, and isolated synthetic staging behind production-forbidden gates; production execution remains unapproved. Migration `032_caseproof_synthetic_trial_observation_context.sql` adds only the fixed Facilitated Session Context to the existing observation and retest tables. Migrations 031 and 032 are not approved for production execution or PHI.

## Purpose

Future CaseProof schema work will eventually need lab directory, case packet, requirement, draft, routing, attachment, AI-review, public-link, audit, and pilot-support storage. Those schemas can affect account isolation, lab exchange, PHI posture, rollback safety, and production recovery.

This plan defines the design gate before any future schema-only migration can be created.

## Current SQL Boundary

The CaseProof SQL migrations currently approved are:

- `018_caseproof_accounts.sql`
- `019_caseproof_lab_directory.sql`
- `020_caseproof_external_exchange_drafts.sql`
- `022_caseproof_synthetic_trial_onboarding_progress.sql`
- `023_caseproof_synthetic_trial_case_summaries.sql`
- `031_caseproof_synthetic_trial_follow_up_retests.sql` (local/test/dev/synthetic staging only)
- `032_caseproof_synthetic_trial_observation_context.sql` (local/test/dev/synthetic staging only)

The CaseProof tables currently approved are:

- `caseproof_accounts`
- `caseproof_account_memberships`
- `caseproof_lab_directory_entries`
- `caseproof_external_exchange_drafts`
- `caseproof_synthetic_trial_onboarding_progress`
- `caseproof_synthetic_trial_case_summaries`
- `caseproof_synthetic_trial_follow_up_retests` (local/test/dev/synthetic staging only)

The `022_caseproof_synthetic_trial_onboarding_progress.sql`, `023_caseproof_synthetic_trial_case_summaries.sql`, `031_caseproof_synthetic_trial_follow_up_retests.sql`, and `032_caseproof_synthetic_trial_observation_context.sql` changes are authorized local/test/dev/synthetic-staging capabilities under production-forbidden runtime gates. Their repository presence and restore-drill coverage do not record or authorize a production migration run.

Each remains an authorized local/test/dev/synthetic-staging capability; none records or authorizes a production migration run.

No additional CaseProof migration beyond these bounded files is approved by this plan.

## Facilitated Session Context Boundary

Migration 032 changes no table ownership and creates no new runtime. It adds a constrained fixed enum to `caseproof_synthetic_trial_observations` and `caseproof_synthetic_trial_follow_up_retests`, preserving version 1 rows as `not_recorded` while requiring version 2 observations to use `unfamiliar_dental_tester_observed` or `assisted_rehearsal`. It adds no identity, free text, contact data, browser data, patient data, PHI, production behavior, sending, upload, public link, exchange, or AI capability.

## Bounded Follow-Up Retest Schema Boundary

Migration 031 supports exactly one server-authoritative in-place retest after a non-empty initial fixed observation. The accepted participant repeats `Setup -> Review -> Report-Back -> Readout`, and the owner compares only fixed categories as `resolved`, `repeated`, or `new`. The explicit two-attempt limit is represented by server state; `completed_at` is server-only metadata. The capability is synthetic-only and facilitated for internal usability, not independent outside-lab validation. It adds no PHI, patient identity, VA data, uploads, public links, exchange, AI, or production behavior.

## Lab Directory Readiness Package

The owner-review package for the future Phase 2 lab directory migration is documented in:

- `docs/caseproof-lab-directory-migration-readiness.md`
- `docs/caseproof-lab-directory-migration-owner-review.md`

That package named the migration as `019_caseproof_lab_directory.sql` and the table as `caseproof_lab_directory_entries`. Tina provided the exact approval phrase before the schema-only migration was created:

```text
Approved: create the schema-only CaseProof migration 019_caseproof_lab_directory.sql for tables caseproof_lab_directory_entries, with no runtime routes, writes, UI, production enablement, or PHI behavior.
```

Later schema approvals must use the actual next migration filename everywhere.

## External Exchange Draft Schema Boundary

The schema-only external exchange draft migration is documented in:

- `docs/caseproof-external-exchange-draft-migration-readiness.md`

That package names the migration as `020_caseproof_external_exchange_drafts.sql` and the table as `caseproof_external_exchange_drafts`. It adds only metadata-only schema and restore-drill count coverage. Runtime draft persistence, routes, dispatch, lab exchange, status-event writes, lab-acceptance writes, public links, attachments, AI behavior, production migration execution, and PHI behavior remain separately gated.

## Synthetic Trial Onboarding Progress Boundary

The repository also contains `022_caseproof_synthetic_trial_onboarding_progress.sql` for `caseproof_synthetic_trial_onboarding_progress`. It is an authorized local/test/dev synthetic capability under the existing production-forbidden runtime gate and adds only bounded synthetic progress metadata plus metadata-only restore-drill count coverage. Its presence does not record or authorize a production migration run, runtime feature enablement, sending, uploads, links, exchange, AI behavior, or PHI behavior.

## Synthetic Trial Case Summary Boundary

`023_caseproof_synthetic_trial_case_summaries.sql` creates `caseproof_synthetic_trial_case_summaries` as a synthetic-only child of a `demo` workspace account. It stores exactly three minimized readiness summaries per workspace and excludes patient, provider, doctor-case, note, attachment, OCR, AI, and raw payload fields. The route is separately default-closed, and production preflight plus the PHI gate require its flag to remain false.

## Future Schema Phase Gates

Every future CaseProof schema phase requires a separate exact owner-approved migration slice before SQL is added.

| Future phase | Candidate tables | Required design proof before SQL | Must remain disabled after SQL |
|---|---|---|---|
| Lab directory | `caseproof_lab_directory_entries` only; any connection-state table requires a separate exact owner-approved migration | schema-only `019_caseproof_lab_directory.sql` and restore-drill count coverage complete | no lab lookup, onboarding, exchange, send, or public directory |
| Case packet | `caseproof_case_packets`, packet item tables | PHI minimization, account/case join, packet projection source, retention, restore counts | no packet generation route, storage upload, send, or public link |
| External exchange draft | `caseproof_external_exchange_drafts` only | schema-only `020_caseproof_external_exchange_drafts.sql`, restore-drill count coverage, and read-only unwired Postgres store complete | no route consumer, runtime write, dispatch, lab exchange, status event, public link, or production enablement |
| Requirements and drafts | `caseproof_case_packet_requirements`, `caseproof_missing_info_drafts` | human-review boundary, draft status vocabulary, no autosend, metadata-only audit | no automatic draft send, lab response route, or external exchange |
| Routing decisions | `caseproof_routing_decisions` | deterministic inputs, account/lab boundaries, human-review requirements | no send permission, lab acceptance, or production approval |
| Attachments/photos | `caseproof_attachments` or equivalent | BAA posture, malware/EXIF/size rules, retention, download auth, no service-worker cache | no upload/download route, storage write, or PHI file handling |
| AI review | `caseproof_ai_reviews` or equivalent | payload minimization, model retention, redaction, log non-echo, human review | no model call, prompt/response storage, or diagnostic claim |
| Public/no-login links | `caseproof_public_links` or equivalent | expiry, scope, audit, token hashing, revoke behavior | no unauthenticated route or public sharing |

## Required Migration Design Package

Before SQL is added, the implementation plan must document:

- exact migration ID and filename;
- exact table names;
- exact columns, types, constraints, indexes, and foreign keys;
- account boundary fields and account-kind checks;
- synthetic/demo separation rules;
- deleted/status lifecycle fields;
- PHI-bearing versus metadata-only columns;
- forbidden raw payload fields;
- restore-drill count expectations;
- rollback and drop safety before enablement;
- production migration runbook impact;
- required-false flags and PHI gate posture if runtime flags will later exist;
- tests for excluded columns and no later-phase table leakage.

## Hard Schema Boundaries

Future migrations must not:

- use display name as identity or permission input;
- mix Tina's VA account data with doctor-office, dental-lab, demo, or platform-admin accounts;
- create case/lab/packet data without an account boundary;
- create public link, attachment, AI, or lab-exchange storage as a side effect of a different phase;
- store raw OCR, raw AI prompts/responses, photo bytes, file bytes, notes, credentialed URLs, tokens, JWTs, or raw request payloads unless a later PHI-reviewed contract explicitly approves that storage class;
- seed real accounts, real labs, real cases, or real PHI;
- enable runtime reads/writes by creating tables.

## Future SQL Test Requirements

The migration slice that adds any future CaseProof SQL must include tests proving:

- only the exact approved migration file is added;
- only exact approved table names are created;
- excluded later-phase table names are absent;
- excluded PHI/raw-payload columns are absent unless specifically approved;
- account boundary columns and foreign keys are present where required;
- soft-delete/status lifecycle is explicit;
- restore-drill counts include the new tables;
- production preflight and PHI gate expectations are documented;
- rollback/drop procedure is documented;
- no route, UI, auth, config, seed, runtime read/write, production flag, or PHI behavior is added by the schema-only slice.

## Owner-Review Language

Future SQL requires a separate constraint-bearing approval phrase that names the exact migration and tables in Tina's approval message itself:

```text
Approved: create the schema-only CaseProof migration <exact migration filename> for tables <exact table names>, with no runtime routes, writes, UI, production enablement, or PHI behavior.
```

The placeholders must be replaced with concrete identifiers in the approval message. An approval that keeps placeholders, says only "the implementation plan", or omits the migration filename or table names is insufficient.

This plan does not approve that future migration. It only defines the guardrails.
