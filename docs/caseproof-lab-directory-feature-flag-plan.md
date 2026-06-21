# CaseProof Lab Directory Feature Flag Plan

Generated: 2026-06-19
Updated: 2026-06-20

Status: disabled feature-flag scaffold implemented. The schema-only SQL migration, restore-drill count coverage, `CASEPROOF_LAB_DIRECTORY_ENABLED=false` config/preflight/PHI-gate scaffold, read-only Postgres store, approved disabled-by-default internal API routes, and approved read-only Settings display/client now exist. The original flag slice did not add route behavior, and later slices consume the flag only for the approved read-only backend lab-directory routes and unavailable/empty/read-only Settings display. No additional web API client methods, UI, service wiring outside the approved route, auth behavior changes, runtime writes, seeds, production flag enablement, public or no-login links, lab exchange, uploads or storage, AI/model calls, case packet tables, missing-info tables, routing-decision tables, or PHI behavior are approved by this flag plan.

## Implemented Flag

The lab-directory dependency order is summarized in `docs/caseproof-lab-directory-implementation-dependency-matrix.md`. Disabled runtime flag scaffolding is complete after the schema-only migration and restore-drill count update, and before backend API routes.

The future synthetic acceptance smoke path is documented in `docs/caseproof-lab-directory-acceptance-smoke-plan.md`; it requires the disabled flag proof to show default false behavior, production preflight required-false behavior, PHI gate required-false behavior, and disabled route 404 before auth.

The implemented disabled flag name is:

```text
CASEPROOF_LAB_DIRECTORY_ENABLED=false
```

This flag is implemented only as disabled scaffolding and as the approved backend route gate:

- it is parsed by backend config;
- it is present in `.env.example`;
- it is required false by production preflight;
- it is required false by the PHI production gate;
- it is consumed only by the approved app bootstrap and read-only lab-directory route boundary;
- it is not read by services, unrelated routes, stores, or web code.

The runtime flag defaults false. Production preflight and PHI gates require it to be explicitly false until a separate owner-approved production window exists.

## Approved Route Gating Behavior

The later approved internal route work uses `CASEPROOF_LAB_DIRECTORY_ENABLED` to gate only the read-only lab-directory API routes:

```http
GET /v1/caseproof/lab-directory
GET /v1/caseproof/lab-directory/:entryId
```

It must not gate unrelated account-scope behavior, current account-scope display behavior, Settings preview behavior, or non-CaseProof sync surfaces.

Approved route behavior requires:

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
- approved lab-directory routes require account support and lab-directory support;
- the lab-directory flag must not be treated as account authorization;
- the account flag must not automatically enable lab-directory routes;
- account-scope endpoint approval did not approve lab-directory endpoint approval.

## Production Preflight And PHI Gate Behavior

The approved flag scaffold added required-false checks to:

```text
scripts/web-sync-production-preflight.mjs
scripts/web-sync-phi-production-gate.mjs
```

This approved slice modifies those scripts only for required-false checks.

The checks fail when `CASEPROOF_LAB_DIRECTORY_ENABLED` is true or missing in production/PHI contexts, unless a later owner-approved production window explicitly documents the flag name, environment, account scope, data class, start/end window, approving owner, rollback owner, support owner, and verification commands.

## Implementation Tests

The approved flag scaffold tests:

- config default false;
- true/false parsing;
- production preflight fails when true;
- production preflight fails when missing;
- PHI gate fails when true;
- PHI gate fails when missing;
- account flag alone does not enable lab-directory routes;
- lab-directory flag without account-scope prerequisites fails closed;
- no POST, PUT, PATCH, or DELETE lab-directory routes;
- no production enablement;
- no lab exchange, write, upload/storage, AI/model call, or PHI behavior.

## Used Approval Phrase

Flag scaffolding implementation was unlocked when Tina provided this exact phrase:

```text
Approved: implement the disabled CaseProof lab directory runtime flag CASEPROOF_LAB_DIRECTORY_ENABLED.
```

Approval for the disabled flag did not approve Postgres store implementation, backend API routes, web API client methods, web display/UI, writes, account switching, production flag enablement, lab exchange, public links, uploads/storage, AI/model calls, or PHI behavior. The Postgres store, internal API route, and read-only web display approval phrases were provided later and are separate from this flag slice.

## Existing Blockers Preserved

The SQL migration approval phrase has been used for the schema-only `019_caseproof_lab_directory.sql` slice:

```text
Approved: create the schema-only CaseProof migration 019_caseproof_lab_directory.sql for tables caseproof_lab_directory_entries, with no runtime routes, writes, UI, production enablement, or PHI behavior.
```

The Postgres store approval phrase has since been used for the platform-local read-only store:

```text
Approved: implement the read-only CaseProof Postgres lab directory store.
```

The internal API route approval phrase has since been used for the disabled-by-default read-only backend routes:

```text
Approved: implement the read-only internal CaseProof lab directory API routes.
```

The web display approval phrase was later used for the approved read-only Settings display/client:

```text
Approved: implement the read-only web CaseProof lab directory display.
```

The next owner-gated implementation remains synthetic acceptance smoke checks, blocked until Tina provides the exact smoke-check approval phrase in `docs/caseproof-lab-directory-acceptance-smoke-plan.md`.

## Static Guard

`sync-backend/tests/caseproofLabDirectoryFeatureFlagPlanDocs.test.ts` proves the flag scaffold remains default-false and required-false in production/PHI gates. It verifies the plan and owner-review docs exist, the flag name and default-false behavior are documented, the account flag relationship is separate, the exact owner approval phrases are recorded, config/preflight/PHI-gate references are limited to the approved files, route references are limited to the approved app and backend route files, and the approved web client/display does not parse or enable the lab-directory flag.
