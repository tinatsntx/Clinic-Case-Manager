# CaseProof Lab Directory Acceptance Smoke Plan

Generated: 2026-06-19
Updated: 2026-07-13

Status: synthetic acceptance smoke checks remain implemented in `sync-backend/tests/caseproofLabDirectoryAcceptanceSmoke.test.ts`, and isolated synthetic staging now exercises the same read-only route/display against one bounded `Synthetic Review Lab` fixture owned by each synthetic trial workspace. The schema, restore drill, default-disabled flag, read-only Postgres store, internal GET routes, Settings display/client, private cache posture, live closed-method probes, and exact-stack browser path are covered. The Dashboard may expose only the compact `Open CaseProof module` shortcut and no lab-directory detail. This staging proof adds no production flag enablement, public/no-login link, lab exchange, upload/storage, AI/model call, clinical case, routing decision, real lab data, or PHI behavior.

## Purpose

This plan defines the synthetic acceptance smoke path for the lab-directory ladder:

```text
schema -> restore-drill count -> disabled runtime flag -> read-only Postgres store -> internal API routes -> read-only web client -> Settings web display -> hardening proof
```

It explains how implementation layers are proven end-to-end without enabling production behavior. Tina has given standing approval to continue forward, and the smoke-check slice is now implemented as synthetic-only test proof while preserving the non-production boundaries below.

Use `docs/caseproof-lab-directory-implementation-handoff.md` as the consolidated checkpoint before running any later implementation slice. The handoff records the completed assets, current protected expansion surfaces, standing approval posture, implementation order, and Slice 26 do-not-duplicate rule.

## Synthetic Smoke Scenario

The implemented smoke uses only obviously synthetic fixtures:

| Fixture | Purpose |
|---|---|
| `synthetic-doctor-office-alpha` | Active doctor-office account that owns the directory entries. |
| `synthetic-dental-lab-alpha` | Separate dental-lab account used only as linked CaseProof account metadata. |
| `synthetic-unmanaged-lab-alpha` | Unmanaged lab entry that proves manual-only behavior. |
| `synthetic-verified-caseproof-lab-alpha` | Verified linked CaseProof lab entry that proves metadata-only seamless-candidate display. |
| `synthetic-in-house-lab-alpha` | In-house lab entry owned by the doctor-office account. |

The smoke must not use real lab names, real patient names, real doctor names, real account identifiers, PHI, case payloads, OCR text, credentialed URLs, screenshots, or raw production logs.

Shared synthetic fixture builders for these examples live in `sync-backend/tests/helpers/caseproofLabDirectoryFixtures.ts` and are documented in `docs/caseproof-lab-directory-synthetic-fixtures.md`. They are test-only and are not database seed data or production data.

## Acceptance Smoke Ladder

### Stage 1 - schema proof

Migration `019_caseproof_lab_directory.sql` creates table `caseproof_lab_directory_entries`.

Proof:

- table exists after the migration;
- only expected columns exist;
- constraints reject invalid rows;
- no unreviewed later-phase tables exist.

### Stage 2 - restore-drill proof

Restore drill includes a count comparison for `caseproof_lab_directory_entries`.

Proof:

- backup/restore count includes the new table;
- logs show metadata-only count proof;
- no row payloads or PHI appear in restore logs.

### Stage 3 - disabled flag proof

Runtime flag `CASEPROOF_LAB_DIRECTORY_ENABLED=false` remains the default and the required production/PHI posture. It is true only in the isolated synthetic-staging profiles where the exact workspace fixture lifecycle is also enabled.

Proof:

- config defaults false;
- production preflight requires false;
- PHI gate requires false;
- disabled routes return 404 before auth.

### Stage 4 - Postgres store proof

Implemented store reads only from `caseproof_lab_directory_entries`.

Proof:

- query uses explicit columns;
- no `SELECT *`;
- no writes;
- created-by-account boundary is enforced;
- foreign account rows are excluded.
- static boundary proof confirms the store is wired only through the approved disabled backend route, not web-facing, and not production-enabled.

### Stage 5 - internal API proof

Implemented internal routes:

```http
GET /v1/caseproof/lab-directory
GET /v1/caseproof/lab-directory/:entryId
```

Proof:

- pure API policy preserves disabled 404 before auth;
- pure API policy rejects client-provided accountId/userId boundaries;
- implemented route evaluates the pure API policy before any store read;
- route tests prove policy adoption or equivalent behavior in the route slice;
- authenticated actor required when enabled;
- active account scope required;
- no global entry lookup;
- response uses minimized DTO fields only;
- actor-scoped responses are `Cache-Control: no-store, private` and vary on authorization/dev identity headers;
- no POST, PUT, PATCH, or DELETE route exists.
- exact-stack smoke sends POST, PUT, PATCH, and DELETE to both paths, requires 404, then proves the GET result is unchanged.

### Stage 6 - web client proof

Implemented web method:

```ts
listCaseProofLabDirectoryEntries()
```

Proof:

- no `accountId` argument;
- no `userId` argument;
- no accountId/userId query params;
- no request body;
- 403 and 404 handled as disabled or unavailable.

### Stage 7 - Settings web display proof

Implemented UI location:

```text
Settings -> CaseProof lab directory
```

Proof:

- read-only display;
- allowed DTO fields only;
- no send/create/invite/verify buttons;
- no lab exchange;
- no PHI;
- no account IDs or raw DB rows.

### Stage 8 - hardening proof

After each runtime slice, prove:

- no production enablement;
- no PHI behavior;
- no write behavior;
- no public/no-login links;
- no lab exchange;
- production preflight and PHI gates remain false-required.

## Pass Criteria

The lab-directory feature is not acceptance-smoke complete until all of these pass:

- schema tests;
- restore-drill tests;
- feature-flag tests;
- production preflight tests;
- PHI gate tests;
- Postgres store tests;
- API route tests;
- web client tests;
- web display tests;
- static boundary tests;
- full backend tests;
- full web tests;
- backend and web builds;
- docker compose config;
- secret and PHI-shaped scans.
- exact-stack OIDC/MFA API and production-browser rehearsal, rollback/restore, reset/reseed, privacy-log review, and scoped teardown.

## Failure And Abort Criteria

Abort the smoke or any later implementation if any of these appear:

- any real PHI in tests, docs, or logs;
- any production enablement;
- any route available without the flag;
- any disabled route authenticates before 404;
- any accountId/userId supplied by web client;
- any accountId/userId query params;
- any global lookup for a lab-directory entry;
- any write path added;
- any lab exchange action added;
- any account ID or raw row exposed in a web DTO or UI;
- any `SELECT *`;
- any unreviewed later-phase table added.

## Approval Phrase References

The source of truth for implementation approval order remains `docs/caseproof-lab-directory-implementation-dependency-matrix.md`. These existing phrases are referenced here only to keep the smoke plan consistent:

```text
Approved: create the schema-only CaseProof migration 019_caseproof_lab_directory.sql for tables caseproof_lab_directory_entries, with no runtime routes, writes, UI, production enablement, or PHI behavior.
```

```text
Approved: implement the disabled CaseProof lab directory runtime flag CASEPROOF_LAB_DIRECTORY_ENABLED.
```

```text
Approved: implement the read-only CaseProof Postgres lab directory store.
```

```text
Approved: implement the read-only internal CaseProof lab directory API routes.
```

```text
Approved: implement the read-only web CaseProof lab directory display.
```

These phrase references are historical audit anchors. Tina's standing approval supersedes exact-phrase waiting, but it does not convert a smoke-check slice into approval for production enablement, writes, lab exchange, public/no-login links, uploads/storage, AI/model calls, or PHI behavior.

## Smoke-Check Approval And Implementation

Standing approval is recorded for the synthetic acceptance smoke-check implementation, now landed in `sync-backend/tests/caseproofLabDirectoryAcceptanceSmoke.test.ts`:

```text
Approved: implement the synthetic CaseProof lab directory acceptance smoke checks.
```

This approval covers only synthetic test/smoke checks. It does not approve production enablement, writes, lab exchange, public/no-login links, uploads/storage, AI/model calls, PHI behavior, or runtime feature expansion beyond the already-approved read-only route/display path.

## Current Boundary Proof

At this checkpoint, the schema, restore-drill count layer, default-disabled flag scaffold, approved read-only Postgres store, internal read-only backend API routes, approved no-argument web client method, Settings read-only display, test-only acceptance proof, and isolated exact-stack proof exist. The separate synthetic workspace lifecycle may create and retire only its one fixed unmanaged-lab fixture when both synthetic staging and lab-directory gates are enabled. The lab-directory store and routes remain read-only. The repo should still have no:

- additional web lab-directory client method beyond the approved no-argument read-only method;
- additional web lab-directory display beyond the approved Settings display.

The read-only store is wired only through `sync-backend/src/app.ts`, `sync-backend/src/routes/caseProofLabDirectory.ts`, and the approved Settings/CaseProof display-client path. `CASEPROOF_LAB_DIRECTORY_ENABLED=false` remains the default and production/PHI requirement; only isolated synthetic staging sets it true alongside the exact synthetic workspace fixture lifecycle. No lab-directory write route, general seed, production enablement, lab exchange, public/no-login link, or PHI behavior exists.

## Static Guard

`sync-backend/tests/caseproofLabDirectoryAcceptanceSmokePlanDocs.test.ts` proves this remains boundary-static. It verifies both docs exist, all eight acceptance stages are listed in order, the synthetic-only scenario is documented, pass and abort criteria are explicit, existing approval phrases are referenced, the smoke-check approval phrase and test file are present, and targeted runtime paths allow only the approved read-only store, backend route, Settings web display/client, and test-only smoke proof while still blocking writes, production enablement, lab exchange, public links, and PHI behavior.

`sync-backend/tests/caseproofLabDirectoryAcceptanceSmoke.test.ts` proves the current synthetic smoke path: disabled routes 404 before auth/store access, enabled list/detail routes derive account scope server-side, spoofed account/user inputs are ignored, minimized DTOs exclude account/raw/PHI fields, ambiguous active account scope fails closed, mutating methods remain unavailable, and the schema/restore/flag/store/route/web-display artifacts are tied together without runtime writes.

`sync-backend/tests/caseproofPostgresLabDirectoryStoreBoundary.test.ts` separately proves the approved store remains read-only, account-bound, one-table-only, explicit-column, wired only through the approved disabled backend route and approved Settings web display/client path, production-disabled, and PHI-free.
