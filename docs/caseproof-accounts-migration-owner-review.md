# CaseProof Accounts Migration Owner Review

Generated: 2026-06-18

Decision requested: approve or reject a future schema-only migration for CaseProof Phase 1 accounts and memberships.

This document is not approval. No SQL migration, table, route, runtime service, UI, auth change, config flag, production preflight change, PHI gate change, seed, storage behavior, lab lookup, AI call, public link, sending, or production PHI behavior is created here.

## Proposed Scope

Future Phase 1 would create only:

- `caseproof_accounts`
- `caseproof_account_memberships`

Future Phase 1 would not create:

- lab directory tables;
- case packet tables;
- case packet requirement tables;
- missing-info draft tables;
- routing decision tables;
- attachment/photo tables;
- public/no-login link tables;
- AI review tables;
- routes, UI, config, flags, preflight scripts, PHI gates, live lab lookup, or sending behavior.

## Decision Checklist

- [ ] Approve creating schema-only CaseProof accounts tables?
- [ ] Confirm Phase 1 includes accounts plus memberships only?
- [ ] Confirm no lab directory, case packets, missing-info, routing, attachment, AI, public-link, send, route, UI, auth, config, preflight, or PHI behavior yet?
- [ ] Confirm Tina's VA account separation is the primary safety invariant?
- [ ] Confirm account ID and account kind are the authorization boundary?
- [ ] Confirm display name/account label is never identity proof or permission input?
- [ ] Confirm demo/synthetic separation cannot be inferred from display name?
- [ ] Confirm no real PHI should be inserted after migration?
- [ ] Confirm audit metadata remains fixed safe vocabulary and cannot encode PHI, raw images, OCR, notes, prompts, responses, file bytes, or credentialed URLs?
- [ ] Confirm restore proof is count-only and does not dump row payloads?
- [ ] Confirm Codex must stop unless the next instruction explicitly approves SQL?

## Owner Questions To Answer Before SQL

- Who is the migration owner?
- Who is the rollback owner?
- Who is the support owner during the migration window?
- Should Phase 1 be one migration file or split into separate account and membership files?
- What exact migration filename should be reserved after the current migration list?
- What exact account/user/role uniqueness policy should the membership table enforce?
- Should any CaseProof audit actions land with Phase 1, or should audit action changes wait for a later runtime slice?
- Should audit `recordType`, `action`, `statusCode`, and `reasonCodes` use a fixed allowlist before any audit SQL changes?
- Which rehearsal database should prove rollback or safe no-op behavior before production?
- What is the approved environment and time window, if any?

## Required Evidence Before Approval

- The readiness package is reviewed: `docs/caseproof-accounts-migration-readiness.md`.
- The row contract is reviewed: `docs/caseproof-account-persistence-contract.md`.
- The schema migration plan is reviewed: `docs/caseproof-schema-migration-plan.md`.
- Static docs tests pass.
- Current SQL migrations contain no CaseProof account tables yet.
- The future SQL acceptance criteria explicitly say no runtime routes, writes, UI, auth changes, config parsing, flags, preflight code, PHI gate code, seeds of real accounts, or production PHI behavior.

## Approval Phrase Required

Codex may not start the actual migration unless Tina explicitly says:

`Approved: create the schema-only CaseProof accounts migration.`

Any softer response should keep the loop at this owner-review checkpoint.
