# CaseProof Future Schema Migration Owner Review

Generated: 2026-06-19

Status: design safety record only. The repository includes `031_caseproof_synthetic_trial_follow_up_retests.sql` and `032_caseproof_synthetic_trial_observation_context.sql` as local/test/dev synthetic capabilities under an existing production-forbidden runtime gate. No owner approval is recorded here for production migration execution or for any later migration, runtime enablement, PHI behavior, sending, uploads, public links, exchange, AI, or vendor action.

## Design Scope

Slice 34 documents the owner gate for future CaseProof schema-only migrations beyond the current approved schema-only migration set.

The current approved SQL boundary remains:

- `018_caseproof_accounts.sql`
- `019_caseproof_lab_directory.sql`
- `020_caseproof_external_exchange_drafts.sql`
- `022_caseproof_synthetic_trial_onboarding_progress.sql` (local/test/dev synthetic only)
- `023_caseproof_synthetic_trial_case_summaries.sql` (local/test/dev synthetic only)
- `caseproof_accounts`
- `caseproof_account_memberships`
- `caseproof_lab_directory_entries`
- `caseproof_external_exchange_drafts`
- `caseproof_synthetic_trial_onboarding_progress` (local/test/dev synthetic only)
- `031_caseproof_synthetic_trial_follow_up_retests.sql`
- `032_caseproof_synthetic_trial_observation_context.sql`
- `caseproof_synthetic_trial_follow_up_retests` (local/test/dev synthetic only)

The `022` and `031` migrations and tables are not evidence of a production migration run and do not authorize a production migration window. Migration 031 records exactly one in-place retest after a non-empty fixed observation, with a server-only `completed_at` marker and an explicit two-attempt limit.

Every later CaseProof schema phase requires a separate exact approval before SQL is added.

## Owner Checklist For Future SQL Slice

- [ ] Approve the exact migration ID and filename?
- [ ] Approve the exact table names?
- [ ] Confirm the slice is schema-only?
- [ ] Confirm no routes, route registration, UI, auth behavior, config parsing, feature flags, runtime reads/writes, writes, seeds, production flag enablement, or PHI behavior?
- [ ] Confirm account boundary columns and account-kind constraints are documented?
- [ ] Confirm Tina's VA account remains isolated?
- [ ] Confirm restore-drill count expectations are documented?
- [ ] Confirm rollback/drop safety before enablement is documented?
- [ ] Confirm no later-phase tables are added as side effects?
- [ ] Confirm no raw OCR, AI prompt/response, photo bytes, file bytes, credentialed URLs, tokens, JWTs, raw request payloads, or PHI are stored unless explicitly approved in the future implementation plan?
- [ ] Confirm no production migration run is approved by the schema-only implementation slice?

## Required Future Approval Phrase

```text
Approved: create the schema-only CaseProof migration <exact migration filename> for tables <exact table names>, with no runtime routes, writes, UI, production enablement, or PHI behavior.
```

The placeholders must be replaced with concrete identifiers in Tina's approval message. An approval that keeps placeholders, says only "the implementation plan", or omits the migration filename or table names is insufficient.

This owner-review record does not approve implementation. It is a guardrail for a later owner-approved schema-only migration slice.
