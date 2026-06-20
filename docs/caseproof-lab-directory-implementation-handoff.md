# CaseProof Lab Directory Implementation Handoff

Generated: 2026-06-19
Updated: 2026-06-20

Status: handoff consolidation and static guard. The schema-only SQL migration `019_caseproof_lab_directory.sql` and metadata-only restore-drill count coverage are implemented. This handoff does not add config parsing, `.env.example` entries, production preflight code, PHI gate code, Postgres store implementation, backend routes, route registration, service wiring, web API client methods, UI, auth behavior changes, runtime reads or writes, seed data, production flag enablement, public or no-login links, lab exchange, uploads or storage, AI/model calls, case packet tables, missing-info tables, routing-decision tables, or PHI behavior.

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

Read-only web CaseProof account-scope display is already implemented. Do not re-run Slice 26 unless tests fail.

## Current Absent Runtime Surfaces

At this checkpoint, these still do not exist:

- `CASEPROOF_LAB_DIRECTORY_ENABLED` config parsing;
- production preflight required-false check for lab-directory flag;
- PHI gate required-false check for lab-directory flag;
- read-only Postgres lab-directory store;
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
- The next owner-gated implementation slice is the disabled feature-flag scaffold only if Tina provides the flag approval phrase.
- Without the flag approval phrase, Codex should work only on owner-independent documentation/static guard cleanup.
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
| Lab directory flag | not implemented | `docs/caseproof-lab-directory-feature-flag-plan.md` | no | flag approval phrase |
| Lab directory Postgres store | not implemented | `docs/caseproof-postgres-lab-directory-store-plan.md` | no | store approval phrase |
| Lab directory API | not implemented | `docs/caseproof-lab-directory-api-plan.md` | no | API approval phrase |
| Lab directory web display | not implemented | `docs/caseproof-lab-directory-web-display-plan.md` | no | web display approval phrase |
| Lab directory synthetic smoke checks | not implemented | `docs/caseproof-lab-directory-acceptance-smoke-plan.md` | no | smoke-check approval phrase |
| Lab exchange | not implemented | future high-risk plan only | no | separate future high-risk plan |

## Static Guard

`sync-backend/tests/caseproofLabDirectoryImplementationHandoffDocs.test.ts` proves this handoff exists, records the completed assets, marks Slice 26 complete/do-not-duplicate, lists absent runtime surfaces, preserves exact approval phrases, records the implementation order, and proves current runtime paths still have no lab-directory config parsing, Postgres store, API route, web client method, or web display.

`sync-backend/tests/caseproofLabDirectoryApprovalPhraseDriftDocs.test.ts` proves every lab-directory `Approved:` phrase remains one of the six canonical phrases above, and reports only offending paths and phrase text if drift appears.

The guard uses targeted scans only. Negative assertion failures should report only offending file paths and matched tokens, not full file contents.
