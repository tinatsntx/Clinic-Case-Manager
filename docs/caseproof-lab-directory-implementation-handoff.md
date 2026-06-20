# CaseProof Lab Directory Implementation Handoff

Generated: 2026-06-19
Updated: 2026-06-20

Status: handoff consolidation and static guard. The schema-only SQL migration `019_caseproof_lab_directory.sql`, metadata-only restore-drill count coverage, disabled `CASEPROOF_LAB_DIRECTORY_ENABLED=false` config/preflight/PHI-gate scaffold, read-only Postgres lab-directory store, Postgres store boundary hardening, and pure lab-directory API policy contract are implemented. This handoff does not add backend routes, route registration, service wiring, web API client methods, UI, auth behavior changes, runtime writes, seed data, production flag enablement, public or no-login links, lab exchange, uploads or storage, AI/model calls, case packet tables, missing-info tables, routing-decision tables, or PHI behavior.

## Purpose

This is the single-source handoff for the CaseProof lab-directory track. Future agents should use it before choosing lab-directory work so they do not duplicate verified slices or confuse fixture adoption with runtime implementation.

The deliverable answers:

```text
What is complete, what is blocked, what exact approval phrases unlock each blocked layer, and what is the next correct implementation order?
```

## Completed Owner-Independent Assets

The following lab-directory assets are complete and may be referenced as prior work:

- lab directory pure contract in `sync-backend/src/platform/labDirectory.ts`;
- lab directory persistence row contract and pure mapper in `sync-backend/src/platform/labDirectoryPersistenceContract.ts`;
- lab directory memory proof under `sync-backend/tests/helpers/memoryCaseProofLabDirectoryStore.ts`;
- lab directory API DTO contract in `sync-backend/src/platform/labDirectoryApiDto.ts`;
- lab directory API policy contract in `sync-backend/src/platform/labDirectoryApiPolicy.ts`;
- lab directory synthetic fixtures under `sync-backend/tests/helpers/caseproofLabDirectoryFixtures.ts`;
- fixture adoption in persistence, memory, DTO, and routing-decision tests;
- import-boundary guard in `sync-backend/tests/caseproofLabDirectoryImportBoundary.test.ts`;
- migration readiness docs in `docs/caseproof-lab-directory-migration-readiness.md`;
- Postgres store plan in `docs/caseproof-postgres-lab-directory-store-plan.md`;
- API route plan in `docs/caseproof-lab-directory-api-plan.md`;
- web display plan in `docs/caseproof-lab-directory-web-display-plan.md`;
- feature-flag plan in `docs/caseproof-lab-directory-feature-flag-plan.md`;
- dependency matrix in `docs/caseproof-lab-directory-implementation-dependency-matrix.md`;
- acceptance smoke plan in `docs/caseproof-lab-directory-acceptance-smoke-plan.md`;
- approval phrase drift guard in `docs/caseproof-lab-directory-approval-phrase-drift-guard.md`.
- schema-only lab-directory SQL migration in `sync-backend/src/db/migrations/019_caseproof_lab_directory.sql`;
- metadata-only restore-drill count coverage for `caseproof_lab_directory_entries`.
- disabled lab-directory runtime flag scaffold in `sync-backend/src/config.ts`, `sync-backend/.env.example`, `scripts/web-sync-production-preflight.mjs`, and `scripts/web-sync-phi-production-gate.mjs`;
- schema-boundary hardening guard in `docs/caseproof-lab-directory-schema-boundary-hardening.md` and `sync-backend/tests/caseproofLabDirectorySchemaBoundary.test.ts`.
- read-only Postgres lab-directory store in `sync-backend/src/platform/caseProofPostgresLabDirectoryStore.ts`, with focused coverage in `sync-backend/tests/platformPostgresLabDirectoryStore.test.ts`.
- Postgres lab-directory store boundary hardening in `docs/caseproof-postgres-lab-directory-store-boundary.md` and `sync-backend/tests/caseproofPostgresLabDirectoryStoreBoundary.test.ts`.
- pure lab-directory API policy contract in `docs/caseproof-lab-directory-api-policy-contract.md` and `sync-backend/tests/platformLabDirectoryApiPolicy.test.ts`.

Read-only web CaseProof account-scope display is already implemented. Do not re-run Slice 26 unless tests fail.

## Current Absent Runtime Surfaces

At this checkpoint, these still do not exist:

- `GET /v1/caseproof/lab-directory`;
- `GET /v1/caseproof/lab-directory/:entryId`;
- web `listCaseProofLabDirectoryEntries` client method;
- Settings -> CaseProof lab directory display;
- lab exchange behavior;
- write behavior;
- public or no-login links;
- PHI behavior.

## Approval Phrase Matrix

Each blocked layer requires the exact phrase in its row. Approval by reference, broad continuation approval, or approval for one row does not unlock another row.

Every executable `Approved:` phrase in lab-directory docs must match the six canonical phrases exactly. `docs/caseproof-lab-directory-approval-phrase-drift-guard.md` exists only to prevent phrase drift; it does not approve SQL, flags, stores, routes, web display, smoke checks, or runtime behavior.

| Layer | Exact approval phrase |
|---|---|
| SQL migration | `Approved: create the schema-only CaseProof migration 019_caseproof_lab_directory.sql for tables caseproof_lab_directory_entries, with no runtime routes, writes, UI, production enablement, or PHI behavior.` |
| Disabled flag scaffold | `Approved: implement the disabled CaseProof lab directory runtime flag CASEPROOF_LAB_DIRECTORY_ENABLED.` |
| Postgres store | `Approved: implement the read-only CaseProof Postgres lab directory store.` |
| Internal API routes | `Approved: implement the read-only internal CaseProof lab directory API routes.` |
| Web display | `Approved: implement the read-only web CaseProof lab directory display.` |
| Synthetic smoke checks | `Approved: implement the synthetic CaseProof lab directory acceptance smoke checks.` |

## Correct Implementation Order

The only approved order is:

1. Schema-only SQL migration.
2. Restore-drill count update.
3. Disabled feature-flag scaffold plus production/PHI required-false gates.
4. Read-only Postgres store.
5. Internal read-only API routes.
6. Read-only web client.
7. Read-only Settings display.
8. Hardening/static guards after every runtime step.
9. Synthetic acceptance smoke checks.

Make these order rules explicit in any future slice:

- No API before schema + store.
- No web display before API + DTO.
- No runtime route before disabled flag scaffold.
- No production enablement before production/PHI gates.
- No lab exchange in lab-directory slices.

## Next-Action Rule

- The SQL phrase has been used for `019_caseproof_lab_directory.sql`, and restore-drill count coverage has been updated.
- The flag phrase has been used for `CASEPROOF_LAB_DIRECTORY_ENABLED`, and production/PHI required-false gate coverage has been updated.
- The store phrase has been used for the read-only Postgres lab-directory store, and the adapter remains platform-local and unwired.
- The next owner-gated implementation slice is the internal read-only lab-directory API routes only if Tina provides the API route approval phrase.
- Without the API route approval phrase, Codex should work only on owner-independent documentation/static guard cleanup.
- Future route implementation must adopt `evaluateCaseProofLabDirectoryApiPolicy` before any lab-directory store read or add equivalent route-level tests in the same owner-approved commit.
- Until that exact approval phrase exists, `labDirectoryApiPolicy` must stay out of app, route, service, web client, and UI runtime paths.
- Do not choose unrelated Slice 26 work.
- Do not create duplicate verification-only commits unless tests changed or failed.
- Do not implement lower-layer runtime pieces out of order.

## Completed/Blocked Scoreboard

| Layer | Status | Commit(s) / docs | Runtime active? | Approval needed? |
|---|---|---|---|---|
| Account scope endpoint | implemented backend-only | `docs/caseproof-account-scope-endpoint-plan.md` | yes, disabled by account flag gates | none for existing endpoint |
| Account scope web display | implemented Settings-only | `docs/caseproof-web-account-scope-display-plan.md` | gated/read-only | none; do not re-run Slice 26 unless tests fail |
| Lab directory SQL | implemented schema-only | `sync-backend/src/db/migrations/019_caseproof_lab_directory.sql`; `docs/caseproof-lab-directory-migration-readiness.md` | no runtime active | none for existing SQL |
| Lab directory restore-drill count | implemented metadata-only | `scripts/web-sync-db-restore-drill.mjs`; `docs/web-sync/database-backup-restore-drill.md` | no runtime active | none for existing count proof |
| Lab directory flag | implemented disabled config-only | `docs/caseproof-lab-directory-feature-flag-plan.md`; `sync-backend/src/config.ts` | no route/store runtime active | none for existing flag scaffold |
| Lab directory Postgres store | implemented read-only platform-local | `sync-backend/src/platform/caseProofPostgresLabDirectoryStore.ts`; `docs/caseproof-postgres-lab-directory-store-plan.md` | no app route wired | none for existing store |
| Lab directory API | not implemented | `docs/caseproof-lab-directory-api-plan.md` | no | API approval phrase |
| Lab directory web display | not implemented | `docs/caseproof-lab-directory-web-display-plan.md` | no | web display approval phrase |
| Lab directory synthetic smoke checks | not implemented | `docs/caseproof-lab-directory-acceptance-smoke-plan.md` | no | smoke-check approval phrase |
| Lab exchange | not implemented | future high-risk plan only | no | separate future high-risk plan |

## Static Guard

`sync-backend/tests/caseproofLabDirectoryImplementationHandoffDocs.test.ts` proves this handoff exists, records the completed assets, marks Slice 26 complete/do-not-duplicate, lists absent route/web runtime surfaces, preserves exact approval phrases, records the implementation order, and proves current app/route/web runtime paths still have no lab-directory API route, web client method, or web display while allowing only the disabled flag scaffold in config/env/gates and the platform-local read-only store adapter.

`sync-backend/tests/caseproofLabDirectorySchemaBoundary.test.ts` proves the approved lab-directory migration remains schema-only, metadata-only, route-inactive, and non-PHI, with table-name references limited to the migration, count-only restore drill, and approved platform-local read-only store outside docs/tests.

`sync-backend/tests/caseproofPostgresLabDirectoryStoreBoundary.test.ts` proves the approved read-only Postgres lab-directory store remains explicit-column, account-bound, one-table-only, write-free, route-free, web-unwired, production-disabled, and PHI-free, with negative failures limited to offending file paths and matched tokens.

`sync-backend/tests/platformLabDirectoryApiPolicy.test.ts` proves the pure future API policy preserves disabled 404 before auth, requires authenticated actor and active account scope when enabled, rejects client-supplied account/user boundary fields, validates list/detail inputs, returns minimized frozen results, and remains route-free, web-free, runtime-unwired, write-free, production-disabled, and PHI-free. `sync-backend/tests/caseproofLabDirectoryApiPlanDocs.test.ts` additionally proves future routes must adopt that policy before any store read or equivalent route-level tests, and that runtime paths cannot import the policy until the exact route approval phrase opens the route slice.

`sync-backend/tests/caseproofLabDirectoryApprovalPhraseDriftDocs.test.ts` proves every lab-directory `Approved:` phrase remains one of the six canonical phrases above, and reports only offending paths and phrase text if drift appears.

The guard uses targeted scans only. Negative assertion failures should report only offending file paths and matched tokens, not full file contents.
