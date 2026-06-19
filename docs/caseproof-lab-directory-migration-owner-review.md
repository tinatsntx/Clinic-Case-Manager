# CaseProof Lab Directory Migration Owner Review

Generated: 2026-06-19

Status: readiness safety record only. No owner approval is recorded here for SQL migrations, database schema changes, restore-drill code, runtime stores, routes, service wiring, UI, auth or config behavior changes, writes, seeds, production migration runs, production flag enablement, public or no-login links, lab exchange, uploads or storage, AI/model calls, or PHI behavior.

## Review Scope

This document records the future owner gate for a Phase 2 schema-only CaseProof lab directory migration.

Future migration filename:

```text
019_caseproof_lab_directory.sql
```

Future table:

```text
caseproof_lab_directory_entries
```

The current approved SQL boundary remains:

- `018_caseproof_accounts.sql`
- `caseproof_accounts`
- `caseproof_account_memberships`

No `019_caseproof_lab_directory.sql` file exists yet. This owner-review record does not approve creating it.

## Future Owner Checklist

- [ ] Approve the exact future migration filename `019_caseproof_lab_directory.sql`?
- [ ] Approve the exact future table name `caseproof_lab_directory_entries`?
- [ ] Confirm the future slice is schema-only?
- [ ] Confirm no runtime routes, route registration, store methods, service wiring, UI, auth/config behavior changes, writes, seeds, production flag enablement, or PHI behavior?
- [ ] Confirm no public or no-login links, lab exchange, uploads/storage, AI/model calls, case packets, missing-info drafts, or routing-decision tables are added?
- [ ] Confirm `display_name` is never identity proof, authorization input, or globally unique identity?
- [ ] Confirm Tina's VA account remains isolated from doctor-office, dental-lab, demo, and platform-admin accounts?
- [ ] Confirm account boundary fields and foreign-key expectations are documented before SQL?
- [ ] Confirm restore-drill table-count expectations will be updated by the later SQL slice?
- [ ] Confirm no production migration run is approved by the schema-only SQL implementation slice?

## Required Future Approval Phrase

The future SQL slice requires Tina to provide this exact phrase before implementation can begin:

```text
Approved: create the schema-only CaseProof migration 019_caseproof_lab_directory.sql for tables caseproof_lab_directory_entries, with no runtime routes, writes, UI, production enablement, or PHI behavior.
```

If another migration is added first, the approval phrase must use the actual next migration filename everywhere.

The approval must be concrete and identifier-bearing. Approval that says only "the plan", "the runbook", "the implementation", or keeps placeholders is insufficient.

This owner-review record does not approve implementation. It only records the exact approval phrase needed for a later owner-approved schema-only migration slice.
