# CaseProof Production Migration Execution Owner Review

Generated: 2026-06-19

Status: design safety record only. No owner approval is recorded here for running production migrations, adding SQL, changing `RUN_MIGRATIONS_ON_START`, setting `ALLOW_AUTO_MIGRATIONS`, setting `PHI_AUTO_MIGRATIONS_APPROVED_FOR_THIS_DEPLOY`, changing config or environment examples, changing production preflight or PHI gate scripts, registering routes, adding UI, adding auth behavior, enabling feature flags, adding runtime reads/writes, seeding data, enabling production flags, or creating PHI behavior.

## Design Scope

Slice 35 documents the owner gate for a future one-off CaseProof production migration execution window.

The current approved SQL boundary remains:

- `018_caseproof_accounts.sql`
- `019_caseproof_lab_directory.sql`
- `020_caseproof_external_exchange_drafts.sql`
- `022_caseproof_synthetic_trial_onboarding_progress.sql` (local/test/dev synthetic only)
- `caseproof_accounts`
- `caseproof_account_memberships`
- `caseproof_lab_directory_entries`
- `caseproof_external_exchange_drafts`
- `caseproof_synthetic_trial_onboarding_progress` (local/test/dev synthetic only)

The `022` migration and table are not evidence of a production migration run and do not authorize a production migration window.

Every production migration run requires a separate exact approval before execution.

## Owner Checklist For Future Production Migration Window

- [ ] Approve the exact target environment and database?
- [ ] Approve the exact migration IDs and filenames?
- [ ] Approve the exact start and end window?
- [ ] Confirm backup or snapshot proof exists outside the repository?
- [ ] Confirm restore-drill or restore-snapshot prerequisite is complete?
- [ ] Confirm pre-window production preflight passes?
- [ ] Confirm pre-window PHI gate passes?
- [ ] Confirm the window is schema migration execution only?
- [ ] Confirm no routes, route registration, UI, auth behavior, config parsing, feature flags, runtime reads/writes, seeds, production flag enablement, or PHI behavior are approved by the migration window?
- [ ] Confirm Tina's VA account remains isolated?
- [ ] Confirm restore proof is metadata-only and count-only?
- [ ] Confirm rollback owner and support owner?
- [ ] Confirm `RUN_MIGRATIONS_ON_START=false` after the window?
- [ ] Confirm `ALLOW_AUTO_MIGRATIONS` and `PHI_AUTO_MIGRATIONS_APPROVED_FOR_THIS_DEPLOY` are cleared after the window if they were used?
- [ ] Confirm runtime feature flag approval is separate from schema migration execution approval?

## Required Future Approval Phrase

```text
Approved: execute the CaseProof production migration window for <environment/database> using migrations <exact migration filenames> during <approved start/end window>, with RUN_MIGRATIONS_ON_START and migration approval variables cleared afterward, and with no runtime routes, runtime writes, UI, production flag enablement, or PHI behavior enabled.
```

The placeholders must be replaced with concrete identifiers in Tina's approval message. An approval that keeps placeholders, says only "the runbook", omits the environment/database, omits migration filenames, or omits the window is insufficient.

This owner-review record does not approve execution. It is a guardrail for a later owner-approved production migration window.
