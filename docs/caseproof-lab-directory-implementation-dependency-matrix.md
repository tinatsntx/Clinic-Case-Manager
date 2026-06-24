# CaseProof Lab Directory Implementation Dependency Matrix

Generated: 2026-06-19
Updated: 2026-06-20

Status: dependency-order documentation and static guard. The schema-only SQL migration, restore-drill count update, disabled `CASEPROOF_LAB_DIRECTORY_ENABLED=false` config/preflight/PHI-gate scaffold, read-only Postgres store, pure API policy adoption guard, internal read-only backend API routes, read-only web API client method, Settings display, and passive Dashboard snapshot are implemented. This slice does not add additional web API client methods, additional UI actions, auth behavior changes, runtime writes, seeds, production flag enablement, public or no-login links, lab exchange, uploads or storage, AI/model calls, case packet tables, missing-info tables, routing-decision tables, or PHI behavior.

## Purpose

This matrix makes the required implementation order explicit for lab-directory runtime behavior.

Earlier gates in this document must land before dependent runtime behavior. Historical implementation steps used the exact approval phrases listed below, and ordered substeps must be explicitly verified in their adjacent slice. Steps are not interchangeable. Later steps depend on earlier ones.

The synthetic end-to-end acceptance smoke path is documented in `docs/caseproof-lab-directory-acceptance-smoke-plan.md`. Tina's standing approval moves that smoke-check slice forward, and the smoke proof must remain synthetic-only with static/runtime checks.

The current consolidated handoff is `docs/caseproof-lab-directory-implementation-handoff.md`. It records completed assets, protected expansion surfaces, the do-not-duplicate Slice 26 note, historical approval phrases, and the next-action rule that synthetic smoke checks are standing-approved. The post-migration schema boundary is hardened in `docs/caseproof-lab-directory-schema-boundary-hardening.md`, the approved store boundary is hardened in `docs/caseproof-postgres-lab-directory-store-boundary.md`, and the route-adopted pure API policy is documented in `docs/caseproof-lab-directory-api-policy-contract.md`.

## Required Dependency Order

1. Schema-only migration:
   complete as `019_caseproof_lab_directory.sql`, creating only table `caseproof_lab_directory_entries`.

2. Restore drill count update:
   complete as metadata-only count coverage for `caseproof_lab_directory_entries` before production migration execution or enablement.

3. Disabled runtime flag scaffolding:
   complete as `CASEPROOF_LAB_DIRECTORY_ENABLED=false` config only, default false, and required false in production preflight and PHI gates.

4. Read-only Postgres lab-directory store:
   complete as platform-local read-only lookup/list methods, with no routes, no UI, and no writes.

4a. Pure lab-directory API policy:
   complete as a pure decision contract consumed by the approved disabled list/detail routes, with no web client, no writes, no exchange, and no production enablement.

4b. Pure policy adoption guard:
   complete as route-plan docs/static coverage proving the approved routes evaluate the policy before any store read; future route expansion must add equivalent route-level tests in the same owner-approved commit.

5. Internal read-only backend API routes:
   `GET /v1/caseproof/lab-directory` and `GET /v1/caseproof/lab-directory/:entryId`, behind the disabled runtime flag and active account scope.

6. Read-only web API client:
   no `accountId` argument, no `userId` argument, no query params, and no request body.

7. Read-only web display:
   `Settings -> CaseProof lab directory` plus `Dashboard -> CaseProof lab directory snapshot`, rendering only minimized DTO fields.

8. Hardening after each runtime slice:
   boundary, static, docs, and behavior tests must pass before expanding to another lab-directory runtime layer.

## Approval Phrase Matrix

This matrix intentionally records the five exact historical approval phrases that unlocked completed implementation work. Restore-drill count updates and read-only web API client work are ordered dependency steps; they must be included and verified in their adjacent slices.

### SQL Migration Approval

```text
Approved: create the schema-only CaseProof migration 019_caseproof_lab_directory.sql for tables caseproof_lab_directory_entries, with no runtime routes, writes, UI, production enablement, or PHI behavior.
```

### Runtime Flag Approval

```text
Approved: implement the disabled CaseProof lab directory runtime flag CASEPROOF_LAB_DIRECTORY_ENABLED.
```

### Postgres Store Approval

```text
Approved: implement the read-only CaseProof Postgres lab directory store.
```

### API Route Approval

```text
Approved: implement the read-only internal CaseProof lab directory API routes.
```

### Web Display Approval

```text
Approved: implement the read-only web CaseProof lab directory display.
```

## Gate Rules

- No API before schema and store.
- No web display before API and DTO.
- No runtime route before flag scaffold exists.
- No production enablement before production preflight and PHI gates explicitly allow it.
- No lab exchange in any lab-directory display or API slice.
- No lab exchange in lab-directory slices.
- No writes until a separate write-path plan exists.
- No public or no-login links in lab-directory slices.
- No active-account bypass: backend must determine account scope, not client query params.
- Display name is never identity.
- `seamlessExchangeEligible` is diagnostic/candidate state, not approval to send.

## Current Runtime Boundary

At this checkpoint, the repo may contain only these approved lab-directory runtime surfaces:

- disabled-by-default backend `GET /v1/caseproof/lab-directory`;
- disabled-by-default backend `GET /v1/caseproof/lab-directory/:entryId`;
- app wiring that constructs the Postgres lab-directory store only when `CASEPROOF_LAB_DIRECTORY_ENABLED=true` and a database URL is present;
- route-only use of the pure API policy and minimized DTO mapper;
- approved no-argument read-only web API client method;
- approved Settings read-only lab-directory display plus passive Dashboard snapshot.

The repo must still have no:

- additional web lab-directory client method beyond the approved no-argument read-only method;
- additional web lab-directory display beyond the approved Settings display and passive Dashboard snapshot.

The schema-only migration, restore-drill count coverage, disabled flag scaffold, approved platform-local read-only Postgres store, and approved internal route are allowed. Pure platform contracts, pure DTO mappers, docs, static tests, and test-only memory helpers are also allowed. They do not authorize web, write, production enablement, lab exchange, public/no-login links, or PHI behavior.

## Static Guard

`sync-backend/tests/caseproofLabDirectoryDependencyMatrixDocs.test.ts` proves this matrix remains boundary-static. It verifies the matrix and owner-review docs exist, all eight dependency steps are listed in order, all five approval phrases are present exactly, gate rules are documented, and targeted runtime paths allow only the approved read-only store, backend API route, no-argument web API client method, Settings display, and passive Dashboard snapshot while still blocking additional web client/display surfaces.

`sync-backend/tests/caseproofLabDirectorySchemaBoundary.test.ts` adds the post-migration hardening proof that `019_caseproof_lab_directory.sql` remains schema-only, metadata-only, table-route-inactive, and non-PHI.

`sync-backend/tests/caseproofPostgresLabDirectoryStoreBoundary.test.ts` adds the post-store hardening proof that the read-only Postgres adapter remains explicit-column, account-bound, write-free, wired only through the approved disabled internal route and approved read-only web display path plus passive Dashboard snapshot, production-disabled, and PHI-free.

`sync-backend/tests/platformLabDirectoryApiPolicy.test.ts` adds the policy proof that lab-directory list/detail route decisions remain disabled-404-before-auth preserving, account-scope-bound, spoof-resistant, read-only, and PHI-free. `sync-backend/tests/caseproofLabDirectoryRouteBoundary.test.ts` hardens the implemented route boundary and approved read-only web client path.
