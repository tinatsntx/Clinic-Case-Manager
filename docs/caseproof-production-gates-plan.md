# CaseProof Production Gates Plan

Generated: 2026-06-18
Updated: 2026-08-14

Status: `CASEPROOF_ACCOUNTS_ENABLED`, `CASEPROOF_LAB_DIRECTORY_ENABLED`, `CASEPROOF_EXTERNAL_EXCHANGE_ENABLED`, `CASEPROOF_SYNTHETIC_TRIAL_WORKSPACE_ENABLED`, `CASEPROOF_SYNTHETIC_CASE_SUMMARIES_ENABLED`, `CASEPROOF_SYNTHETIC_TRIAL_REVIEW_PROGRESS_ENABLED`, `CASEPROOF_SYNTHETIC_TRIAL_MISSING_INFORMATION_RESOLUTION_ENABLED`, `CASEPROOF_SYNTHETIC_TRIAL_PRODUCTION_HOLD_CHOICE_ENABLED`, `CASEPROOF_SYNTHETIC_STAGING_ENABLED`, and `CASEPROOF_HOSTED_HUMAN_TRIAL_ENABLED` are implemented as disabled required-false runtime gates. The synthetic trial-workspace, synthetic case-summary, synthetic trial review-progress, synthetic missing-information resolution, synthetic production-hold choice, synthetic-staging, and hosted human-trial gates are additionally rejected by backend config in production. This document enables no production behavior.

The missing-information-resolution gate and its synthetic-only lifecycle are published at exact SHA `310b1118d4ffff2efc41ba89e3d1ad6d92fa9bb8`; Web Sync CI run `31822691407` passed all four jobs. That proof does not enable the gate in production, grant PHI authority, or replace provider configuration, hosted admission, or human trial evidence.

## Implemented Disabled Flag

`CASEPROOF_ACCOUNTS_ENABLED`, `CASEPROOF_LAB_DIRECTORY_ENABLED`, `CASEPROOF_EXTERNAL_EXCHANGE_ENABLED`, `CASEPROOF_SYNTHETIC_TRIAL_WORKSPACE_ENABLED`, `CASEPROOF_SYNTHETIC_CASE_SUMMARIES_ENABLED`, `CASEPROOF_SYNTHETIC_TRIAL_REVIEW_PROGRESS_ENABLED`, `CASEPROOF_SYNTHETIC_TRIAL_MISSING_INFORMATION_RESOLUTION_ENABLED`, `CASEPROOF_SYNTHETIC_TRIAL_PRODUCTION_HOLD_CHOICE_ENABLED`, `CASEPROOF_SYNTHETIC_STAGING_ENABLED`, and `CASEPROOF_HOSTED_HUMAN_TRIAL_ENABLED` are parsed by backend config, documented in `.env.example`, and rejected by production preflight and the PHI gate unless they are explicitly `false`.

The hosted human-trial gate additionally requires `CASEPROOF_HOSTED_HUMAN_TRIAL_WINDOW_EXPIRES_AT` as an exact UTC timestamp no more than two hours in the future. Long hosted synthetic token issuance stops automatically at that timestamp. Production preflight and the PHI gate require this timestamp to be unset.

The synthetic trial-workspace flag has one narrow non-production consumer: authenticated local, test, development, or synthetic-staging create/read/reset of a generic demo account and owner membership. It requires the accounts flag and a database, returns `404` before auth while disabled, and cannot be loaded as enabled when `NODE_ENV=production`. The synthetic-staging flag has one narrower consumer: the separately named local/ephemeral-CI `NODE_ENV=staging` stack. It requires OIDC, the synthetic IdP, exact MFA, seeded synthetic data, the accounts/workspace gates, closed risky runtime flags, the exact isolated `caseproof_synthetic_staging` database service identity, and the fixed localhost OIDC/web identity. Compose publishes its web and API ports on host loopback only. It is not a generic hosted-staging switch, does not make staging production-like, and cannot truthfully report `synthetic_only` while configured for a shared or differently named database. Neither flag enables invites, uploads, sending, public links, exchange, AI, or PHI behavior. There is no production-approved window for either flag.

The lab-directory flag has a dedicated boundary document at `docs/caseproof-lab-directory-feature-flag-plan.md`. Remaining CaseProof feature flags are planning placeholders only and are not implemented.

## Tentative Future Flags

These names are planning placeholders. They are not implemented.

```text
CASEPROOF_CASE_PACKETS_ENABLED=false
CASEPROOF_ROUTING_ENABLED=false
CASEPROOF_PUBLIC_LINKS_ENABLED=false
CASEPROOF_ATTACHMENTS_ENABLED=false
CASEPROOF_AI_REVIEW_ENABLED=false
```

## Required-False Production Policy

Production preflight and PHI gate scripts require `CASEPROOF_ACCOUNTS_ENABLED=false`, `CASEPROOF_LAB_DIRECTORY_ENABLED=false`, `CASEPROOF_EXTERNAL_EXCHANGE_ENABLED=false`, `CASEPROOF_SYNTHETIC_TRIAL_WORKSPACE_ENABLED=false`, `CASEPROOF_SYNTHETIC_CASE_SUMMARIES_ENABLED=false`, `CASEPROOF_SYNTHETIC_TRIAL_REVIEW_PROGRESS_ENABLED=false`, `CASEPROOF_SYNTHETIC_TRIAL_MISSING_INFORMATION_RESOLUTION_ENABLED=false`, `CASEPROOF_SYNTHETIC_TRIAL_PRODUCTION_HOLD_CHOICE_ENABLED=false`, `CASEPROOF_SYNTHETIC_STAGING_ENABLED=false`, `CASEPROOF_HOSTED_HUMAN_TRIAL_ENABLED=false`, and no hosted human-trial expiry. Before production PHI use, future production preflight and PHI gate scripts should require every additional CaseProof runtime flag to be explicitly false unless a narrow owner-approved window is recorded.

Any future owner-approved override should record:

- exact flag name;
- backend/environment;
- account scope;
- allowed data class;
- start and end time or review date;
- approving owner;
- rollback owner;
- support owner;
- verification command results.

Any future schema-only production migration approval should be recorded separately from runtime flag approval and follow `docs/caseproof-production-migration-execution-plan.md`. It should name the environment, exact migration IDs/files, backup or snapshot proof, restore proof, approved window, approving owner, rollback owner, post-window verification, and proof that `RUN_MIGRATIONS_ON_START=false` after the window.

## Gate Coverage Needed Before Additional Runtime Flags Exist

Before additional runtime flags exist, the next planning/test slice should require updates across config policy docs, `.env.example`, Render/environment docs, production preflight, PHI gate, and tests. Future tests should prove:

- missing variables do not silently enable CaseProof behavior;
- truthy variants are rejected unless the corresponding owner-approved window is present;
- public links, attachments, AI review, and external exchange each require separate approval;
- disabled CaseProof routes are not registered, or return 404 before body parsing, upload parsing, or model dispatch;
- VA external exchange cannot be enabled by a commercial account flag;
- demo/synthetic enablement cannot imply production enablement.

## Production PHI Gate Additions

The PHI gate should treat the following as separate approval classes:

- account persistence;
- lab directory persistence;
- case packet persistence;
- routing decision persistence;
- missing-info drafts;
- public/no-login links;
- attachments/photos;
- AI review;
- external CaseProof lab exchange.

Approval for one class must not imply approval for another.

## Operational Evidence

Before any future flag is enabled outside local synthetic development, the slice should record:

- tests and build results;
- sensitive-pattern scan;
- production preflight result;
- PHI gate result;
- restore-drill impact;
- audit-log minimization review;
- validation-error and audit-log non-echo evidence for PHI-risk inputs;
- rollback command or procedure;
- owner-approved scope.
