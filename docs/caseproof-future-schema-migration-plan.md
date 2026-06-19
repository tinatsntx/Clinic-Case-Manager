# CaseProof Future Schema Migration Plan

Generated: 2026-06-19

Status: docs and static guards only. Phase 1 accounts SQL already exists as `018_caseproof_accounts.sql`; the Phase 2 lab directory readiness package now documents the future `019_caseproof_lab_directory.sql` approval phrase without creating SQL. This plan does not create additional SQL migrations, tables, columns, indexes, constraints, restore-drill code, runtime stores, routes, UI, auth behavior, config changes, feature flags, writes, seeds, production migration runs, production flag enablement, or PHI behavior.

## Purpose

Future CaseProof schema work will eventually need lab directory, case packet, requirement, draft, routing, attachment, AI-review, public-link, audit, and pilot-support storage. Those schemas can affect account isolation, lab exchange, PHI posture, rollback safety, and production recovery.

This plan defines the design gate before any future schema-only migration can be created.

## Current SQL Boundary

The only CaseProof SQL migration currently approved is:

- `018_caseproof_accounts.sql`

The only CaseProof tables currently approved are:

- `caseproof_accounts`
- `caseproof_account_memberships`

No later CaseProof migration is approved by this plan.

## Lab Directory Readiness Package

The owner-review package for the future Phase 2 lab directory migration is documented in:

- `docs/caseproof-lab-directory-migration-readiness.md`
- `docs/caseproof-lab-directory-migration-owner-review.md`

That package names the future migration as `019_caseproof_lab_directory.sql` and the future table as `caseproof_lab_directory_entries`, but it is not approval to create either. It exists only to make the later owner approval phrase concrete and copy/pasteable:

```text
Approved: create the schema-only CaseProof migration 019_caseproof_lab_directory.sql for tables caseproof_lab_directory_entries, with no runtime routes, writes, UI, production enablement, or PHI behavior.
```

If a different migration is added first, the later approval must use the actual next migration filename everywhere.

## Future Schema Phase Gates

Every future CaseProof schema phase requires a separate exact owner-approved migration slice before SQL is added.

| Future phase | Candidate tables | Required design proof before SQL | Must remain disabled after SQL |
|---|---|---|---|
| Lab directory | `caseproof_lab_directory_entries` only for the readiness package; any connection-state table requires a separate exact owner-approved migration | readiness package complete for future `019_caseproof_lab_directory.sql`; SQL still requires exact owner approval | no lab lookup, onboarding, exchange, send, or public directory |
| Case packet | `caseproof_case_packets`, packet item tables | PHI minimization, account/case join, packet projection source, retention, restore counts | no packet generation route, storage upload, send, or public link |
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
