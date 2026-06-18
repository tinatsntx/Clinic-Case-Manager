# CaseProof Production Gates Plan

Generated: 2026-06-18

Status: production-gate planning only. No config parsing, feature flags, production preflight code, PHI gate code, routes, migrations, UI, or production behavior are changed by this document.

## Tentative Future Flags

These names are planning placeholders. They are not implemented.

```text
CASEPROOF_ACCOUNTS_ENABLED=false
CASEPROOF_LAB_DIRECTORY_ENABLED=false
CASEPROOF_CASE_PACKETS_ENABLED=false
CASEPROOF_ROUTING_ENABLED=false
CASEPROOF_PUBLIC_LINKS_ENABLED=false
CASEPROOF_ATTACHMENTS_ENABLED=false
CASEPROOF_AI_REVIEW_ENABLED=false
CASEPROOF_EXTERNAL_EXCHANGE_ENABLED=false
```

## Required-False Production Policy

Before production PHI use, future production preflight and PHI gate scripts should require every CaseProof runtime flag to be explicitly false unless a narrow owner-approved window is recorded.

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

Any future schema-only production migration approval should be recorded separately from runtime flag approval. It should name the environment, exact migration IDs/files, backup or snapshot proof, restore proof, approved window, approving owner, rollback owner, post-window verification, and proof that `RUN_MIGRATIONS_ON_START=false` after the window.

## Gate Coverage Needed Before Runtime Flags Exist

Before runtime flags exist, the next planning/test slice should require updates across config policy docs, `.env.example`, Render/environment docs, production preflight, PHI gate, and tests. Future tests should prove:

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
