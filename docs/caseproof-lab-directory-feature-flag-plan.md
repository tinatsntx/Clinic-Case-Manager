# CaseProof Lab Directory Feature Flag Plan

Generated: 2026-06-19

Status: feature-flag planning and static guard only. The schema-only SQL migration and restore-drill count coverage now exist. This slice does not add config parsing for `CASEPROOF_LAB_DIRECTORY_ENABLED`, does not add the flag to `.env.example`, and does not change production preflight, PHI gate, runtime route behavior, Postgres store implementation, API routes, web API client methods, UI, service wiring, auth behavior, runtime reads or writes, seeds, production flag enablement, public or no-login links, lab exchange, uploads or storage, AI/model calls, case packet tables, missing-info tables, routing-decision tables, or PHI behavior.

## Future Flag

The lab-directory dependency order is summarized in `docs/caseproof-lab-directory-implementation-dependency-matrix.md`. Disabled runtime flag scaffolding is planned after the schema-only migration and restore-drill count update, and before backend API routes.

The future synthetic acceptance smoke path is documented in `docs/caseproof-lab-directory-acceptance-smoke-plan.md`; it requires the disabled flag proof to show default false behavior, production preflight required-false behavior, PHI gate required-false behavior, and disabled route 404 before auth.

The future planning-only flag name is:

```text
CASEPROOF_LAB_DIRECTORY_ENABLED=false
```

This flag is not implemented yet:

- it is not parsed by backend config;
- it is not present in `.env.example`;
- it is not added to production preflight;
- it is not added to the PHI production gate;
- it is not read by runtime routes or services;
- it is not read by web code.

When implemented later, the runtime flag must default false. Future production preflight and PHI gates must require it to be explicitly false until a separate owner-approved production window exists.

## Future Gating Behavior

When implemented later, `CASEPROOF_LAB_DIRECTORY_ENABLED` should gate only the future read-only lab-directory API routes:

```http
GET /v1/caseproof/lab-directory
GET /v1/caseproof/lab-directory/:entryId
```

It must not gate unrelated account-scope behavior, current account-scope display behavior, Settings preview behavior, or non-CaseProof sync surfaces.

Future route behavior should require:

- disabled route returns 404 before auth;
- enabled route still requires authenticated actor;
- enabled route still requires active CaseProof account scope;
- enabled route uses only read-only store methods;
- enabled route returns minimized DTOs only;
- no lab exchange or write behavior;
- no production enablement by default.

## Relationship To Existing Account Flag

The existing implemented flag is:

```text
CASEPROOF_ACCOUNTS_ENABLED
```

Rules:

- the account scopes flag exists already;
- the lab-directory flag is separate;
- future lab-directory routes require account support and lab-directory support;
- the lab-directory flag must not be treated as account authorization;
- the account flag must not automatically enable lab-directory routes;
- account-scope endpoint approval does not approve lab-directory endpoint approval.

## Future Production Preflight And PHI Gate Behavior

Future code must add required-false checks to:

```text
scripts/web-sync-production-preflight.mjs
scripts/web-sync-phi-production-gate.mjs
```

This slice must not modify those scripts.

The future checks should fail when `CASEPROOF_LAB_DIRECTORY_ENABLED` is true or missing in production/PHI contexts, unless a later owner-approved production window explicitly documents the flag name, environment, account scope, data class, start/end window, approving owner, rollback owner, support owner, and verification commands.

## Future Implementation Tests

A later implementation slice must test:

- config default false;
- true/false parsing;
- disabled route 404 before auth;
- production preflight fails when true;
- production preflight fails when missing;
- PHI gate fails when true;
- PHI gate fails when missing;
- account flag alone does not enable lab-directory routes;
- lab-directory flag without account-scope prerequisites fails closed;
- no POST, PUT, PATCH, or DELETE lab-directory routes;
- no production enablement;
- no lab exchange, write, upload/storage, AI/model call, or PHI behavior.

## Required Future Approval Phrase

Future flag scaffolding implementation is blocked until Tina provides this exact phrase:

```text
Approved: implement the disabled CaseProof lab directory runtime flag CASEPROOF_LAB_DIRECTORY_ENABLED.
```

Approval for the future disabled flag would not approve Postgres store implementation, backend API routes, web API client methods, web display/UI, writes, account switching, production flag enablement, lab exchange, public links, uploads/storage, AI/model calls, or PHI behavior.

## Existing Blockers Preserved

The SQL migration approval phrase has been used for the schema-only `019_caseproof_lab_directory.sql` slice:

```text
Approved: create the schema-only CaseProof migration 019_caseproof_lab_directory.sql for tables caseproof_lab_directory_entries, with no runtime routes, writes, UI, production enablement, or PHI behavior.
```

The Postgres store implementation remains blocked until Tina provides:

```text
Approved: implement the read-only CaseProof Postgres lab directory store.
```

The internal API route implementation remains blocked until Tina provides:

```text
Approved: implement the read-only internal CaseProof lab directory API routes.
```

The web display implementation remains blocked until Tina provides:

```text
Approved: implement the read-only web CaseProof lab directory display.
```

## Static Guard

`sync-backend/tests/caseproofLabDirectoryFeatureFlagPlanDocs.test.ts` proves this remains planning-only. It verifies the plan and owner-review docs exist, the future flag name and default-false behavior are documented, the account flag relationship is separate, the exact owner approval phrase is recorded, and no runtime config parsing, `.env.example` entry, production preflight check, PHI gate check, lab-directory route, web client method, web UI, or Postgres store implementation exists yet.
