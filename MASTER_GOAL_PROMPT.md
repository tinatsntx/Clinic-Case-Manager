# CaseProof / CCM Master Goal Prompt

Updated: 2026-06-21. This is the single document to start or restart the autonomous loop for the CaseProof Platform direction inside the Clinic Case Manager repository.

It supersedes the previous parity-only goal after owner approval. The old parity goal still matters, but it is now one workstream inside the larger CaseProof platform vision.

## The Goal (paste this to start the loop)

```text
/goal Run the autonomous loop from MASTER_GOAL_PROMPT.md on origin/main.
TOP GOAL: evolve Clinic Case Manager into the doctor-office module of the CaseProof Platform while preserving current CCM/iPhone functionality and safety.

CaseProof Platform direction:
- CCM is the doctor-office/clinic-side module.
- CaseProof Dental is the lab-side module.
- A clinic must be able to send a case to any lab.
- If the lab has CaseProof, routing/status/missing-info/remake feedback is seamless and structured.
- If the lab does not have CaseProof, CCM still creates a safe universal case packet and tracks the case manually.
- CCM must support separate accounts/workspaces, including Tina's VA account isolated from other doctor-office and lab accounts.
- AI-assisted case-packet review is a future upgrade: it may help identify missing or unclear case information from photos/files, but it must stay human-reviewed, non-diagnostic, and gated.

CURRENT PRIORITY: the CaseProof account foundation is complete through Phase 1 accounts SQL, disabled production/PHI gates, pure read-only account store contracts, a read-only Postgres account store, static boundary hardening, the approved disabled-by-default read-only internal account-scope endpoint, the approved Settings-only read-only account-scope display, the Settings-only non-authorizing preview, planning docs/static guards for future real active-account selection, a pure/unwired in-memory web active-account state helper, docs/static guards for future account-scoped authorization, docs/static guards for future schema-only migrations, docs/static guards for future production migration execution, the schema-only lab-directory migration plus restore-drill count coverage, pure lab-directory persistence row mappers, a test-only lab-directory memory proof, the approved platform-local read-only Postgres lab-directory store, Postgres lab-directory store boundary hardening, implemented disabled-by-default read-only internal lab-directory API routes, route-boundary hardening, a pure/unwired minimized lab-directory API DTO contract consumed only by that route, a pure lab-directory API policy contract consumed only by that route, the approved Settings-only read-only lab-directory web display/client, the approved disabled `CASEPROOF_LAB_DIRECTORY_ENABLED=false` config/preflight/PHI-gate scaffold, lab-directory schema-boundary hardening, docs/static guards for the lab-directory implementation dependency matrix and gate order, implemented test-only lab-directory synthetic acceptance smoke checks, test-only synthetic lab-directory fixture builders adopted by existing pure lab-directory, DTO, and routing-decision tests, static import-boundary hardening around those fixtures, pure lab-directory mappers, platform barrel usage, approved read-only route/display surfaces, remaining protected expansion surfaces, the consolidated lab-directory implementation handoff/static guard, the lab-directory approval-phrase drift guard, the Settings-only synthetic CaseProof human-review UI proof, the pure no-login/public-link contract, the pure attachment/photo contract, the pure AI runtime gate, the pure limited pilot gate, docs/static verified-lab onboarding/live-lookup planning, docs/static external exchange/send planning, the pure external exchange/send non-dispatch contract, the disabled `CASEPROOF_EXTERNAL_EXCHANGE_ENABLED=false` config/preflight/PHI-gate scaffold, docs/static external exchange/send route-manifest and disabled-route planning, the pure external exchange/send route-policy contract, the disabled external exchange/send route implementation proof, enabled synthetic metadata-only route policy adoption, docs/static metadata-only request-body schema planning, the pure request-body schema contract, historical disabled/no-parse request-body schema runtime non-adoption proof, docs/static request-body parser-readiness guard, Slice 101 hosted CI evidence refresh, Slice 102 hosted CI evidence refresh, Slice 103 hosted CI evidence refresh, route-local request-body parser proof, request-body schema class mismatch guard, read-draft GET body fail-closed guard, POST query-before-parser guard, POST active-account-before-parser guard, parser response/unsupported-route surface-minimization guard, the pure external exchange draft persistence contract, test-only hostile-body fail-closed coverage across all enabled synthetic POST draft candidates, the schema-only external exchange draft migration with restore-drill count coverage, the read-only external exchange draft Postgres store, the pure metadata-only external exchange draft read response contract, the read-only internal external exchange draft GET route, the pure external exchange draft preparation candidate contract, docs/static external exchange draft-write scope planning, and the pure prepared-draft preflight/idempotency contract. Tina has given standing move-forward approval, including narrowly scoped runtime slices with recorded operational scope; continue in small documented, reviewed, verified slices, and do not bundle account switching UI, App-level active-account runtime state, account-scoped authorization runtime enforcement, account-scoped case filtering, account-scoped backend requests, runtime sharing, public lab link issuance or redemption, AI packet review, attachment sync/upload/storage, further migrations, production migration runs, additional CaseProof routes beyond the approved disabled lab-directory read routes and external-exchange draft candidates, request-body parsing beyond the sanitized parser proof, auth integration changes, writes, production flag enablement, draft write persistence, or production PHI exchange into a slice unless that slice records the operational scope and passes the relevant gates.

Loop: read VISION.md -> read docs/caseproof-platform-roadmap.md -> read docs/vision-goal-loop-status.md -> choose the highest-value unmet safe slice -> implement -> test -> commit -> guarded push to origin/main -> update roadmap/status and CHATGPT_CODEX_HANDOFF.md -> continue. Tina has given standing move-forward approval, including narrowly scoped runtime slices with recorded operational scope, so do not idle on owner/exact-phrase gates; if a risky surface lacks operational facts, keep advancing the next small disabled/default-false, synthetic, tested slice instead of waiting.
```

## Required Reading Before Work (in order)

1. `MASTER_GOAL_PROMPT.md` — operating rules.
2. `VISION.md` — product compass for CaseProof Platform + CCM.
3. `docs/caseproof-platform-roadmap.md` — ordered roadmap and slices.
4. `docs/account-isolation-and-lab-routing-contract.md` — account/workspace/lab routing contract.
5. `docs/caseproof-ai-case-packet-review-contract.md` — AI review contract and safety boundaries.
6. `docs/vision-goal-loop-status.md` — current parity/status scoreboard; keep it accurate.
7. `CHATGPT_CODEX_HANDOFF.md` — implementation audit trail; read the most recent dated entries.

## Why This Goal (owner context)

- Tina wants CCM to remain valuable for her own clinic work and eventually support a separate VA account plus separately created doctor-office accounts.
- Tina also wants doctor offices to send to any lab, with seamless automatic exchange when the lab uses CaseProof Dental.
- The highest-value differentiator is AI-assisted case-packet review: before shipping or receiving, the app can help verify whether required items appear present, readable, and matched to the case.
- This must be built carefully: no diagnostic AI claims, no unreviewed auto-decisions, no mixed-account data, and no real PHI/attachment/AI payload expansion without a concrete tracked slice, documented PHI posture, and passing gates.

## Loop Mechanics

Each cycle:

1. Read the current roadmap/status.
2. Pick the highest-value standing-approved verified slice.
3. Keep the slice small and safe.
4. Add or update tests/docs/gates.
5. Run local checks.
6. Commit.
7. `git fetch origin` immediately before push.
8. If `origin/main` moved, stop and reconcile.
9. Push to `origin/main` only after reconciling.
10. Update `docs/vision-goal-loop-status.md`, `docs/caseproof-platform-roadmap.md` if status changed, and `CHATGPT_CODEX_HANDOFF.md` with metadata-only proof.
11. Name the next slice and continue.

A passing slice is not completion. Keep looping.

## Mainline And Writer Rules

- Work directly on `main` tracking `origin/main`, unless Tina explicitly says otherwise.
- Guarded pushes are mandatory.
- No force-push or history rewrite.
- Do not disturb legacy worktrees unless explicitly instructed.
- If another agent moved `origin/main`, stop and reconcile before pushing.

## Verification Matrix

- **Docs-only:** `git diff --check`; changed-line secret/PII scan; no PHI/examples with real identifiers.
- **Web:** `cd web && npm test`; `cd web && npm run build`.
- **Backend:** `cd sync-backend && npm test`; `cd sync-backend && npm run build`.
- **iOS/Swift:** local Windows host may not compile; push conservative Swift only when necessary, then prove through GitHub Actions `iOS Tests` and `Build iOS IPA (unsigned)` and record run IDs.
- **Security gates:** any risky new backend surface must be disabled-by-default, return 404 when disabled, and be added to production preflight / PHI gate checks with covering tests.
- **Timezone:** clinic reporting math uses `America/Chicago` unless a future organization-level timezone contract says otherwise.

## Safety Rules (Non-Negotiable)

- Never write PHI, real patient identifiers, case photos, OCR dumps, raw AI responses, raw payloads, notes, screenshots with sensitive data, credentials, tokens, JWTs, credentialed URLs, or real account identifiers into commits, docs, tests, logs, or messages.
- Synthetic data only.
- New cross-account behavior must fail closed.
- VA account data must remain isolated from other doctor-office/lab/demo/commercial accounts.
- New public/no-login links must be contract-first, short-lived, scoped, auditable, and disabled until approved.
- New AI review behavior must be human-reviewed, non-diagnostic, and disabled until approved.
- Do not enable automatic email sending; mailto/draft flows that the user confirms are acceptable only where already approved.
- Do not expand attachment/photo/AI-payload storage without a tracked slice, documented PHI posture, and passing gates.

## Standing Approval And Protected Boundaries

Tina has given standing move-forward approval, including narrowly scoped runtime behavior with recorded operational scope. Do not stop overnight waiting for owner approval or an exact phrase. Continue through the roadmap in small reviewed slices, with evidence recorded after each push.

Standing approval does not remove implementation discipline. Each slice still must stay narrow, preserve disabled/default-false behavior until deliberately changed, use synthetic data in commits/tests/docs, fail closed on ambiguous account scope, and record verification. If a step needs unavailable credentials, device access, vendor state, production environment details, or real PHI source material, record that specific operational blocker and keep working on another safe slice rather than idling.

Protected boundaries for each slice:

- Enabling any production feature flag.
- Deploying backend changes to production.
- Adding real PHI to new surfaces.
- Creating public/no-login lab response links.
- Enabling attachment/photo upload or sync beyond existing approved behavior.
- Enabling AI case-packet review for real cases.
- Sending automatic emails.
- Mixing or sharing VA data with any external lab/account.
- Performing physical-device proof sessions.
- Taking paid/destructive/vendor actions.

## Ordered Work Queue

Status as of 2026-06-21: the pure CaseProof contract ladder is complete through account isolation, lab routing, neutral case packets, CDL adapter, requirement templates, packet review, missing-info drafts, inert AI review contracts, lab directory, lab-directory persistence row mappers, test-only lab-directory memory proof, the approved read-only Postgres lab-directory store, Postgres lab-directory store boundary hardening, docs/static lab-directory API planning, the pure lab-directory API DTO contract, the pure lab-directory API policy contract, docs/static lab-directory web display planning, the approved Settings-only read-only lab-directory web display/client, disabled lab-directory feature-flag scaffolding, docs/static lab-directory dependency matrix/gate-order planning, implemented test-only lab-directory synthetic acceptance smoke checks, test-only synthetic lab-directory fixture builders adopted by existing pure lab-directory, DTO, and routing-decision tests, lab-directory import-boundary hardening, schema-boundary hardening, the consolidated lab-directory implementation handoff, the lab-directory approval-phrase drift guard, routing decision integration, the Settings-only synthetic human-review UI proof, the pure no-login/public-link contract, the pure attachment/photo contract, the pure AI runtime gate, the pure limited pilot gate, the docs/static verified-lab onboarding/live-lookup plan, the docs/static external exchange/send gate plan, the pure external exchange/send non-dispatch contract, the pure external exchange/send route-policy contract, docs/static metadata-only external exchange request-body schema planning, the pure metadata-only external exchange request-body schema contract, historical disabled/no-parse request-body schema runtime non-adoption proof, docs/static request-body parser-readiness guard, route-local request-body parser proof, parser response/unsupported-route surface minimization, pure external exchange draft persistence contract, schema-only external exchange draft migration, read-only external exchange draft Postgres store, pure metadata-only external exchange draft read response contract, read-only internal external exchange draft GET route, pure external exchange draft preparation candidate contract, and docs/static external exchange draft-write scope planning. The account runtime-gate ladder has advanced through the Phase 1 accounts-only SQL migration, disabled `CASEPROOF_ACCOUNTS_ENABLED` production/PHI gate, pure read-only account store contracts, test-only memory proof, read-only Postgres adapter, static adapter boundary guard, the approved disabled backend account-scope endpoint, the approved Settings-only read-only account-scope display, the Settings-only preview, a pure/unwired in-memory web active-account helper, docs/static account-scoped authorization design, docs/static future schema migration design, docs/static production migration execution design, the schema-only lab-directory migration with restore-drill count proof, disabled `CASEPROOF_LAB_DIRECTORY_ENABLED=false` production/PHI gates, the platform-local read-only lab-directory Postgres adapter, the approved disabled internal read-only lab-directory API routes with route-boundary hardening, the approved Settings-only read-only lab-directory display/client, the test-only synthetic acceptance smoke proof, the Settings-only synthetic local-state human-review proof, the pure public-link non-issuance contract, the pure attachment/photo non-storage contract, the pure AI runtime non-invocation gate, the pure limited pilot non-start gate, the docs/static verified-lab onboarding/live-lookup plan, the docs/static external exchange/send gate plan, the pure external exchange/send non-dispatch contract, disabled `CASEPROOF_EXTERNAL_EXCHANGE_ENABLED=false` config/preflight/PHI gates, docs/static external exchange/send route-manifest and disabled-route planning, the pure external exchange/send route-policy contract, disabled external exchange/send route implementation proof, enabled synthetic metadata-only route policy adoption, allowlisted auth-fixture CI proof, docs/static metadata-only request-body schema planning, the pure request-body schema contract, historical disabled/no-parse runtime non-adoption proof, docs/static parser-readiness guard, route-local parser proof, request-body schema class mismatch guard, read-draft GET body fail-closed guard, POST query-before-parser guard, POST active-account-before-parser guard, parser response/unsupported-route surface-minimization guard, pure external exchange draft persistence contract, schema-only external exchange draft migration with restore-drill count proof, read-only external exchange draft Postgres store, pure metadata-only external exchange draft read response contract, read-only internal external exchange draft GET route, pure external exchange draft preparation candidate contract, and docs/static external exchange draft-write scope planning. Account switching UI, App-level active-account runtime state, account-scoped authorization runtime enforcement, account-scoped case filtering, additional web lab-directory UI beyond the approved Settings-only display/client, further SQL migrations, production migration runs, public link issuance/redemption, sending, uploads, storage, AI calls, AI packet review model calls, AI prompt/response/result storage, pilot start, writes, production flag enablement, runtime live lookup, runtime lab onboarding, runtime lab exchange, lab acceptance, status events, request-body parsing beyond the sanitized parser proof, draft write persistence, external exchange/send dispatch behavior, and PHI behavior are not started.

Slice 95 update: enabled synthetic metadata-only route policy adoption is complete as no-parse policy verdict proof only. The four draft route manifest candidates still return disabled `404` before auth and body parsing while `CASEPROOF_EXTERNAL_EXCHANGE_ENABLED=false`; when synthetically enabled, they return only the pure route-policy verdict after backend auth and exactly-one-active-membership resolution. POST bodies are rejected before parsing or account lookup, and any query string is rejected generically before account lookup without passing client query keys into policy evaluation. The next standing-approved slice is metadata-only external exchange request-body schema planning.

Slice 96 update: the Slice 95 scheduled check found Web Sync CI failed only in the security-scan job because a new synthetic bearer fixture was not on the existing allowlist. `sync-backend/tests/caseproofExternalExchangeRoutes.test.ts` now uses the existing allowlisted synthetic bearer fixture; local backend tests/build and the exact security scan passed, and Web Sync CI run `27896530664` passed for `f570590ee6e2e9d7919ed00aba1aef874cdfcbc4`. The next standing-approved slice remains metadata-only external exchange request-body schema planning.

Slice 97 update: metadata-only external exchange request-body schema planning is complete as docs/static guard only in `docs/caseproof-external-exchange-request-body-schema-plan.md` and `docs/caseproof-external-exchange-request-body-schema-owner-review.md`. It names future draft request, confirmation, cancellation, and no-body read schema labels, forbids client boundary fields/PHI/delivery/public-link/attachment/AI/write fields, preserves no route parsing or draft persistence, and Web Sync CI run `27896895137` passed for `8cc6631aaa3f2d4aaf4e53acfee7d8c1930dafd9`. The next standing-approved slice is the pure/unwired metadata-only external exchange request-body schema contract.

Slice 98 update: pure/unwired metadata-only external exchange request-body schema contract is complete in `sync-backend/src/platform/caseProofExternalExchangeRequestBodyContract.ts`, with docs in `docs/caseproof-external-exchange-request-body-contract.md`. It defines strict draft request, confirmation, cancellation, and no-body candidate schemas; fails closed on recursive client boundary fields, PHI, delivery, public-link, attachment, AI, write, send, and lab-acceptance fields; keeps route body parsing, draft persistence, send dispatch, lab exchange, status-event writes, lab-acceptance writes, public links, attachment storage, AI runtime, feature-flag enablement, and production PHI entry false; remains unwired from backend routes/runtime; and Web Sync CI run `27897330089` passed for `7b99c6590203f9af03a9680ee739579b0a07fc21`. Slice 99 later completed the disabled/no-parse request-body schema runtime non-adoption guard.

Slice 99 update: disabled/no-parse request-body schema runtime non-adoption proof is complete in `sync-backend/tests/caseproofExternalExchangeRoutes.test.ts`, `sync-backend/tests/caseproofExternalExchangeRequestBodyRuntimeNonAdoption.test.ts`, and `docs/caseproof-external-exchange-request-body-runtime-non-adoption.md`. Valid contract-shaped draft request, confirmation, and cancellation POST bodies still return disabled `404` before auth/body parsing while the flag is false and synthetically enabled `400 invalid_request` before account lookup; the route does not import the pure request-body contract, does not read `request.body`, does not define body schemas, and does not echo body identifiers. This remains non-adoption proof only, adds no parser, draft persistence, dispatch, exchange, write, UI, production flag enablement, or PHI behavior, and Web Sync CI run `27897735495` passed for `38fb8d3da3bb24db1dc936a145d2386be3d57cdf`.

Slice 100 update: hosted CI evidence for Slice 99 is recorded in coordination/status docs. This is docs-only evidence refresh and adds no runtime source, tests, routes, stores, web behavior, config, migration, production flag, write path, request-body parsing, lab exchange, public/no-login link, upload/storage path, AI/model call, send path, or PHI behavior.

Slice 101 update: request-body parser readiness is complete as docs/static guard only in `docs/caseproof-external-exchange-request-body-parser-readiness.md`, `docs/caseproof-external-exchange-request-body-parser-readiness-owner-review.md`, and `sync-backend/tests/caseproofExternalExchangeRequestBodyParserReadiness.test.ts`. It defines required evidence before any later parser slice may read request bodies, while preserving current no-parser runtime posture and adding no route parser, draft persistence, dispatch, exchange, write, UI, production flag enablement, or PHI behavior. Web Sync CI run `27898201708` passed for `bdb17a6cac9a998cebc8cbcc5eb776d27181f170`.

Slice 102 update: hosted CI evidence for Slice 101 is recorded in coordination/status docs. This is docs/test coordination-only evidence refresh and adds no runtime source, routes, stores, API client, UI, config, migration, write path, request-body parsing, lab exchange, public/no-login link, upload/storage path, AI/model call, send path, production flag enablement, or PHI behavior.

Slice 103 update: hosted CI evidence for Slice 102 is recorded in coordination/status docs. Web Sync CI run `27902575239` passed for `2613cc82779d86eb3bb1d8f269732135282c99af`. This is docs/test coordination-only evidence refresh and adds no runtime source, routes, stores, API client, UI, config, migration, write path, request-body parsing, lab exchange, public/no-login link, upload/storage path, AI/model call, send path, production flag enablement, or PHI behavior.

Slice 104 update: route-local request-body parser proof is complete for the three enabled synthetic POST external-exchange draft candidates. Web Sync CI run `27902709983` passed for Slice 103 at `698b0e6d8799d87d47ea21cc92c5d87b40fab3b1`. Disabled routes still return `404` before auth/body parsing while the flag is false. Enabled valid POST bodies are evaluated only after auth, operator-or-stricter role, no query metadata, exactly one active membership, and allowed route policy; responses contain only sanitized policy/parser metadata and do not echo schema versions, packet/review/routing/draft identifiers, idempotency-key values, lab-directory entry IDs, or raw body content. This adds no draft persistence, exchange persistence, status-event persistence, lab-acceptance write, queue job, route consumer, API client, UI, delivery integration, public/no-login link, upload/storage path, AI/model call, send path, production flag enablement, pilot start, or PHI behavior.

Slice 105 update: request-body schema class mismatch guard is complete for the three enabled synthetic POST external-exchange draft candidates. Valid metadata-only bodies from the wrong documented body class now fail closed as sanitized `schema_rejected` with `requestBodySchemaAllowed=false`, no body identifier echo, no lab-directory lookup, and no fetch/send behavior. This adds no draft persistence, exchange persistence, status-event persistence, lab-acceptance write, queue job, route consumer, API client, UI, delivery integration, public/no-login link, upload/storage path, AI/model call, send path, production flag enablement, pilot start, or PHI behavior.

Slice 106 update: read-draft GET body fail-closed guard is complete. Enabled `GET /v1/caseproof/external-exchange/drafts/:draftId` requests with a body now return policy-only `400 invalid_request`, omit `requestBodySchema`, do not echo body identifiers, and perform no lab-directory lookup or fetch/send behavior. This adds no draft persistence, exchange persistence, status-event persistence, lab-acceptance write, queue job, route consumer, API client, UI, delivery integration, public/no-login link, upload/storage path, AI/model call, send path, production flag enablement, pilot start, or PHI behavior.

Slice 107 update: POST query-before-parser guard is complete. Enabled POST draft candidates with spoofed query metadata plus valid matching bodies now return policy-only `400 invalid_request` before account lookup and before parser proof, omit `requestBodySchema`, do not echo query/body identifiers, and perform no account lookup, lab-directory lookup, or fetch/send behavior. This adds no draft persistence, exchange persistence, status-event persistence, lab-acceptance write, queue job, route consumer, API client, UI, delivery integration, public/no-login link, upload/storage path, AI/model call, send path, production flag enablement, pilot start, or PHI behavior.

Slice 108 update: POST active-account-before-parser guard is complete. Enabled POST draft candidates with valid matching bodies now return policy-only `403` before parser proof when active account scope is missing, inactive, ambiguous, invalid, or below the operator role. Responses omit `requestBodySchema`, do not echo body identifiers, and perform only `listMembershipsForUser` with no account lookup, lab-directory lookup, or fetch/send behavior. This adds no draft persistence, exchange persistence, status-event persistence, lab-acceptance write, queue job, route consumer, API client, UI, delivery integration, public/no-login link, upload/storage path, AI/model call, send path, production flag enablement, pilot start, or PHI behavior.

Slice 109 update: parser response and unsupported-route surface minimization is complete. Successful enabled POST parser-proof responses now have exact top-level `policy` and `requestBodySchema` keys, the sanitized schema summary omits `schemaVersion`, unsupported external-exchange paths and methods return sanitized `404` under disabled and enabled flag states, and unknown-route errors no longer reflect query metadata. This adds no new CaseProof route, draft persistence, exchange persistence, status-event persistence, lab-acceptance write, queue job, route consumer, API client, UI, delivery integration, public/no-login link, upload/storage path, AI/model call, send path, production flag enablement, pilot start, or PHI behavior.

Slice 110 update: pure external exchange draft persistence contract is complete as a runtime-unwired row-shape and mapper proof in `sync-backend/src/platform/caseProofExternalExchangeDraftPersistenceContract.ts`, with docs in `docs/caseproof-external-exchange-draft-persistence-contract.md`. It defines strict metadata-only future draft rows, account/channel/state invariants, active/deleted mapping helpers, and keeps draft persistence, send dispatch, lab exchange, status-event writes, lab-acceptance writes, writes, public links, attachment storage, AI runtime, and production PHI entry false. This adds no SQL migration, Postgres store, route, route consumer, API client, UI, dispatch, exchange, status event, lab acceptance, public link, attachment storage, AI call, production flag enablement, runtime write, or PHI behavior.

Slice 111 update: enabled hostile-body fail-closed coverage now applies across all three synthetic POST draft candidates. Malformed, oversized, unsupported content-type, risky, and PHI-shaped bodies return fail-closed responses with no body identifier echo, no lab-directory lookup, and no send or fetch behavior. This is test/docs only and adds no new route, parser expansion, persistence, dispatch, lab exchange, status event, lab acceptance, UI, write, production flag enablement, or PHI behavior.

Slice 112 update: schema-only external exchange draft migration is complete locally in `sync-backend/src/db/migrations/020_caseproof_external_exchange_drafts.sql`, with static SQL tests and restore-drill count coverage. It creates only `caseproof_external_exchange_drafts`, preserves metadata-only columns and constraints, and adds no Postgres store, route consumer, API client, UI, runtime read/write, dispatch, lab exchange, status event, lab acceptance, public/no-login link, upload/storage behavior, AI/model call, production flag enablement, production migration execution, pilot start, or PHI behavior.

Slice 113 update: read-only Postgres external exchange draft store is complete locally in `sync-backend/src/platform/caseProofPostgresExternalExchangeDraftStore.ts`, with behavior and boundary tests. At the Slice 113 checkpoint it was unwired; Slice 115 later wired it only through app startup and the internal read-only GET draft route. It exposes only prepared-draft lookup/list methods, reads explicit metadata columns from `caseproof_external_exchange_drafts`, filters by `source_account_id`, `draft_state = 'prepared'`, and `deleted_at IS NULL`, reuses the pure draft row mapper, fails closed on duplicate/ambiguous rows, and adds no service/web/config wiring, runtime write, dispatch, lab exchange, status event, lab acceptance, public link, attachment storage, AI/model call, production flag enablement, pilot start, or PHI behavior. Local verification passed: focused store/boundary/parser-doc suite 7 files / 45 tests, backend full suite 124 files / 1204 tests, backend audit, backend build, web audit, web full suite 19 files / 256 tests, web build, Docker compose config, `git diff --check` with CRLF notices only, exact Web Sync CI security scan across 338 tracked files, generated-artifact guard, helper-agent store boundary review, helper-agent docs consistency review, and helper focused store/boundary suite 3 files / 17 tests.

Slice 114 update: pure metadata-only external exchange draft read response contract is complete locally in `sync-backend/src/platform/caseProofExternalExchangeDraftReadContract.ts`, with behavior and boundary tests plus docs in `docs/caseproof-external-exchange-draft-read-contract.md`. It returns only minimized prepared-draft metadata (`draftId`, `actionClass`, `deliveryChannel`, `draftState`, `synthetic`, `createdAt`, `updatedAt`), fails closed for missing/ambiguous/cross-account/mismatched/invalid/deleted/terminal records, rejects persistence-record pass-through, and at that checkpoint added no GET route adoption, app/route/store/service/web/config wiring, runtime write, dispatch, lab exchange, status event, lab acceptance, public link, attachment storage, AI/model call, production flag enablement, pilot start, or PHI behavior. Local verification passed: focused read-contract/store/parser-doc bundle 7 files / 45 tests, backend full suite 126 files / 1215 tests, backend audit, backend build, web audit, web full suite 19 files / 256 tests, web build, Docker compose config, `git diff --check` with CRLF notices only, runtime read-contract/store adoption scans, changed-file sensitive scan, and two helper-agent reviews.

Slice 115 update: read-only internal external exchange draft GET route adoption is complete locally in `sync-backend/src/routes/caseProofExternalExchange.ts` and `sync-backend/src/app.ts`, with route and boundary tests. The handler runs only after disabled-route, auth, operator-or-stricter role, no-query, exactly-one-active-membership, no-body, and route-policy gates; calls only `getPreparedDraftById(activeAccountScope.accountId, requestedDraftId)`; returns exact `policy` plus `draftRead` metadata; and fails closed for missing store, missing draft, store failure, spoofed query metadata, GET bodies, and invalid or ambiguous scope. It adds no POST route write behavior, draft write persistence, dispatch, lab exchange, status event, lab acceptance, API client, UI, public/no-login link, attachment storage, AI/model call, production flag enablement, pilot start, or PHI behavior. Local verification passed: focused implementation/docs bundle 6 files / 46 tests, focused runtime-doc/platform bundle 5 files / 24 tests, stale boundary focused rerun 3 files / 22 tests, backend full suite 126 files / 1217 tests, backend audit, backend build, web audit, web full suite 19 files / 256 tests, web build, Docker compose config, `git diff --check` with CRLF notices only, read-route/store write-SQL scan with only a CORS method false positive, runtime enablement-token scan with only test assertion strings, stale coordination/roadmap scan corrected, final docs/static guard rerun 8 files / 46 tests, and two helper-agent reviews. Hosted proof passed: Web Sync CI run `27907667338` for `498900dd4d0c50886dbc8bb7ee335e78c4a13a19`.

Slice 117 update: external-exchange docs/static wording now reflects the Slice 115 read-only GET draft route adoption without implying POST draft writes, dispatch, lab exchange, status events, public links, attachments, AI, production enablement, or PHI behavior. Historical Slice 113 notes now clarify that the draft store was unwired at that checkpoint and was later adopted only through app startup and the internal read-only GET draft route seam. Local verification passed: focused docs/static guard suite 4 files / 26 tests, stale wording scan, `git diff --check` with CRLF notices only, and two helper-agent read-only scans.

Slice 118 update: pure external exchange draft preparation candidate contract is complete in `sync-backend/src/platform/caseProofExternalExchangeDraftPreparationContract.ts`, with docs in `docs/caseproof-external-exchange-draft-preparation-contract.md`. It validates only synthetic metadata-only candidate facts from the request-body schema result, strict draft request body, eligible send non-dispatch result, active source account scope, server-derived draft context, and the pure draft persistence mapper. It blocks confirmation/cancellation/no-body schemas, unsupported send-only action classes, mismatched action/channel/scope/lab-directory linkage, raw idempotency-key echo, unsafe metadata fields, non-synthetic candidates, and keeps every write/dispatch/exchange/public-link/attachment/AI/production/PHI switch false. This adds no POST route adoption, store method, draft write persistence, dispatch, lab exchange, status event, lab acceptance, API client, UI, public/no-login link, upload/storage path, AI/model call, production flag enablement, pilot start, or PHI behavior. Local verification passed: focused prep/platform/runtime-doc suite 4 files / 24 tests, broader external-exchange guard suite 7 files / 49 tests, backend full suite 128 files / 1230 tests, backend build, backend audit, web full suite 19 files / 256 tests, web audit, web build, Docker compose config, `git diff --check` with CRLF notices only, runtime adoption/switch scans with no matches, pure-contract SQL scan with no matches, and three helper-agent read-only reviews. Web Sync CI run `27908508550` passed for `de34e5365021cc5837c1423ba7b56fe51f745f18`.

Slice 119 update: hosted CI evidence for Slice 118 is recorded in coordination/status docs. This is docs/status evidence refresh only and adds no runtime source, tests, routes, stores, web behavior, config, migration, production flag, write path, request-body parsing, lab exchange, public/no-login link, upload/storage path, AI/model call, send path, or PHI behavior.

Slice 120 update: docs/static external exchange draft-write scope planning is complete in `docs/caseproof-external-exchange-draft-write-scope-plan.md`, with owner-review checklist in `docs/caseproof-external-exchange-draft-write-scope-owner-review.md` and static guard coverage in `sync-backend/tests/caseproofExternalExchangeDraftWriteScopePlanDocs.test.ts`. The plan limits a later first write to one synthetic metadata-only `prepared` row in `caseproof_external_exchange_drafts`, requires duplicate or ambiguous active prepared drafts to fail closed, and adds no runtime source, route adoption, store write method, SQL migration, API client, UI, config, production flag enablement, request-body expansion, draft write persistence, dispatch, lab exchange, status-event write, lab-acceptance write, public/no-login link, attachment storage, AI/model call, pilot start, or PHI behavior. Web Sync CI run `27909104586` passed for `490a9d4f72e6afaca6ed903b421f2ccaba3a1256`.

Slice 121 update: pure prepared-draft preflight/idempotency contract is complete in `sync-backend/src/platform/caseProofExternalExchangePreparedDraftPreflightContract.ts`, with docs in `docs/caseproof-external-exchange-prepared-draft-preflight-contract.md`. It accepts backend-derived active source account scope, an eligible pure preparation result, and an explicit idempotency digest lookup summary that distinguishes no active match, one active match, and ambiguous active matches. It returns a new prepared-draft candidate, an idempotent existing prepared draft, or a fail-closed blocked result; identical retries return the existing metadata-only prepared draft while same-digest metadata mismatches, foreign rows, deleted rows, terminal rows, invalid lookups, raw idempotency keys, unsafe payload fields, and PHI-shaped fields fail closed. This adds no route, app wiring, store method, SQL migration, API client, UI, config, production flag enablement, draft write persistence, dispatch, lab exchange, status-event write, lab-acceptance write, public/no-login link, attachment storage, AI/model call, pilot start, or PHI behavior. Local verification passed: focused preflight/docs/runtime/index suite 5 files / 33 tests, adjacent draft ladder suite 14 files / 98 tests, backend full suite 131 files / 1252 tests, backend build, `git diff --check` with CRLF notices only, prepared-draft write-adoption scan with no matches, runtime preflight-adoption scan with no matches, and tighter credential-shaped scan with no matches.

Slice 122 update: Postgres prepared-draft create proof is complete in `sync-backend/src/platform/caseProofPostgresExternalExchangeDraftStore.ts`, with docs in `docs/caseproof-external-exchange-draft-persistence-contract.md` and `docs/caseproof-external-exchange-draft-write-scope-plan.md`. The store now exposes `createPreparedDraftIfAbsent`, validates metadata-only candidates through the pure mapper, uses `BEGIN` plus `pg_advisory_xact_lock` on `(source_account_id, idempotency_key_digest)`, fails closed on duplicate active rows and same-digest metadata conflicts, inserts only one explicit-column synthetic `prepared` row into `caseproof_external_exchange_drafts`, and returns only `created`, `idempotent_existing`, or `blocked`. This adds no POST route adoption, API client, UI, config, production flag enablement, dispatch, lab exchange, status-event write, lab-acceptance write, public/no-login link, attachment storage, AI/model call, pilot start, or PHI behavior. Local verification passed: focused store/write-scope/runtime-doc/request-body guard suite 8 files / 56 tests, backend full suite 131 files / 1255 tests, backend build, `git diff --check` with CRLF notices only, changed-file secret-pattern scan with no matches, and Codex state DB subagent cleanup verification with 0 unarchived spawned children in both state stores.

Slice 123 update: route-level draft-write readiness proof is complete in `sync-backend/src/platform/caseProofExternalExchangeDraftWriteReadinessContract.ts` and `sync-backend/src/routes/caseProofExternalExchange.ts`. Valid metadata-only create-draft parser-proof responses now include a minimized `draftWriteReadiness` object that reports server-derived draft context is still required, preparation/preflight/store call are unavailable, and no write/dispatch/exchange/status/public-link/attachment/AI/production/PHI switch is enabled. Confirm/cancel parser-proof responses remain policy plus sanitized request-body schema only. The response does not echo account IDs, user IDs, raw idempotency keys, packet/routing/lab identifiers, request body IDs, drafts, or persistence data, and no POST route calls `createPreparedDraftIfAbsent`. Local verification passed: focused Slice 123 suite 8 files / 62 tests, focused guard rerun 2 files / 14 tests after allowlist alignment, backend full suite 133 files / 1263 tests, backend build, `git diff --check` with CRLF notices only, changed-file secret-pattern scan with no matches, POST route/service draft-store-write scan with no matches, and Codex state DB subagent cleanup verification with 0 unarchived spawned children in both state stores. Web Sync CI run `27913427440` passed for `b3a81851e0845a18461eb6c907dd532878af6b22`.

Slice 124 update: route-level draft-preparation handoff proof is complete in `sync-backend/src/platform/caseProofExternalExchangeDraftPreparationHandoffContract.ts` and `sync-backend/src/routes/caseProofExternalExchange.ts`. Valid metadata-only create-draft parser-proof responses now include a minimized `draftPreparationHandoff` object that reports server-derived active account scope and strict draft request-body acceptance while the external exchange/send contract result, server draft context, pure preparation candidate, prepared-draft preflight, and store write call remain unavailable. Confirm/cancel parser-proof responses remain policy plus sanitized request-body schema only. The response does not echo account IDs, user IDs, raw idempotency keys, packet/routing/lab identifiers, request body IDs, drafts, idempotency digests, or persistence data, and no POST route calls `createPreparedDraftIfAbsent`, the pure preparation contract, or prepared-draft preflight. Local verification passed: focused Slice 124 suite 9 files / 70 tests, backend full suite 135 files / 1272 tests, backend build, and two helper-agent reviews. This adds no POST route draft persistence, dispatch, lab exchange, status-event write, lab-acceptance write, public/no-login link, attachment storage, AI/model call, pilot start, production flag enablement, or PHI behavior.

Slice 125 update: route-level draft assembly proof is complete in `sync-backend/src/platform/caseProofExternalExchangeDraftAssemblyContract.ts` and `sync-backend/src/routes/caseProofExternalExchange.ts`. Valid metadata-only create-draft parser-proof responses now include a minimized `draftAssembly` object that reports server-derived active account scope and strict draft request-body acceptance while the external exchange/send contract result and server draft context remain unavailable in the route, so preparation input is not ready. Confirm/cancel parser-proof responses remain policy plus sanitized request-body schema only. The pure contract recognizes a future fully synthetic preparation-input shape in tests, but no POST route calls the pure preparation contract, prepared-draft preflight, or `createPreparedDraftIfAbsent` store method. Local verification passed: focused Slice 125 suite 6 files / 48 tests, backend full suite 137 files / 1281 tests, backend build, `git diff --check` with CRLF notices only, POST route/service draft-write/preparation/preflight no-go scan with no matches, added-line sensitive-pattern scan with no matches, and Codex state DB subagent cleanup verification with 514 spawned helper threads archived and 0 unarchived. This adds no POST route draft persistence, dispatch, lab exchange, status-event write, lab-acceptance write, public/no-login link, attachment storage, AI/model call, pilot start, production flag enablement, or PHI behavior.

Slice 126 update: pure draft server-facts proof is complete in `sync-backend/src/platform/caseProofExternalExchangeDraftServerFactsContract.ts`, with docs in `docs/caseproof-external-exchange-draft-server-facts-contract.md`. It assembles an eligible non-dispatch external exchange/send contract result through the pure send contract and validates strict metadata-only server draft context from already-derived server routing, packet-review, verified-lab lookup, and draft-context facts. It proves those facts can feed Slice 125 draft assembly as preparation input ready without calling the pure preparation contract, prepared-draft preflight, or `createPreparedDraftIfAbsent`. The contract is route-unconsumed and adds no POST route draft persistence, route write path, dispatch, lab exchange, status-event write, lab-acceptance write, public/no-login link, attachment storage, AI/model call, pilot start, production flag enablement, or PHI behavior.

Slice 127 update: route-level draft server-facts readiness proof is complete in `sync-backend/src/platform/caseProofExternalExchangeDraftServerFactsReadinessContract.ts`, with docs in `docs/caseproof-external-exchange-draft-server-facts-readiness-contract.md`. Valid create-draft parser-proof responses now include minimized `draftServerFactsReadiness` metadata that names server routing decision, packet review, verified-lab lookup, and server draft-context sources as required while reporting those facts unavailable, the server-facts assembler uncalled, and preparation input not ready. The route still passes unavailable facts into draft assembly and calls no pure server-facts assembler, pure preparation contract, prepared-draft preflight, or `createPreparedDraftIfAbsent`. This adds no POST route draft persistence, route write path, dispatch, lab exchange, status-event write, lab-acceptance write, public/no-login link, attachment storage, AI/model call, pilot start, production flag enablement, or PHI behavior.

### Remaining Runtime Gate Ladder

1. Later external-exchange behavior beyond the read-only GET draft route, pure draft preparation candidate contract, Slice 119 hosted-proof refresh, Slice 120 draft-write scope planning, Slice 121 pure prepared-draft preflight/idempotency contract, Slice 122 Postgres prepared-draft create proof, Slice 123 route-level draft-write readiness, Slice 124 route-level draft-preparation handoff proof, Slice 125 route-level draft assembly proof, Slice 126 pure draft server-facts proof, and Slice 127 route-level draft server-facts readiness proof remains a separate non-PHI slice. Next safe work is server-owned fact-source derivation planning/readiness before the create-draft route consumes server facts or calls the pure preparation contract, prepared-draft preflight, or store write method; dispatch, lab exchange, status writes, public links, attachments, AI, production flag enablement, and PHI behavior remain not started.

### Phase 0 — Documentation and compass update

1. Replace `VISION.md` with the CaseProof platform vision.
2. Replace/update `MASTER_GOAL_PROMPT.md` with this goal.
3. Add `docs/caseproof-platform-roadmap.md`.
4. Add `docs/account-isolation-and-lab-routing-contract.md`.
5. Add `docs/caseproof-ai-case-packet-review-contract.md`.
6. Add a handoff entry explaining that this is a docs-only product-direction update.

### Phase 1 — Account isolation foundation

1. Contract-first organization/account model.
2. Backend validation types for organization scope.
3. Tests proving no unscoped access.
4. Read-only Settings account-scope display and non-authorizing preview are complete; real active-account selection must proceed as a separate fail-closed tracked slice.
5. No external lab sharing yet.

### Phase 2 — Universal lab directory and routing contract

1. Lab profile/connection contract.
2. Unmanaged-lab routing contract.
3. CaseProof-lab routing contract.
4. Disabled backend validation only.
5. Web read-only lab directory/settings surface.

### Phase 3 — Case packet foundation

1. Case packet projection from current CDL/LabCase fields.
2. Requirement template contract for crown, bridge, implant crown.
3. Deterministic checklist validation.
4. Case packet preview/download/copy for unmanaged labs.
5. No automatic email or public links yet.

### Phase 4 — CaseProof lab exchange foundation

1. Disabled-by-default CaseProof lab exchange routes.
2. Clinic-lab connection handshake contract.
3. Missing-info request contract.
4. Status event contract.
5. Read-only web views for synthetic connected-lab cases.

### Phase 5 — AI case-packet review prototype

1. Synthetic-only AI review fixtures.
2. Evidence/observation/result data contracts.
3. Human override contract.
4. Web prototype for review result display.
5. No real photos/PHI in commits, tests, docs, logs, or screenshots; production PHI work needs a concrete PHI posture and passing gates.

### Phase 6 — Receive/rework/remake loop

1. Remake/rework event contract.
2. Reason taxonomy.
3. Lab/office responsibility categories.
4. Scorecard inputs.
5. Reporting preview.

### Phase 7 — Production readiness and commercialization

1. Tenant billing/pricing model contract.
2. BAA/vendor posture checklist.
3. Production preflight expansion.
4. Limited pilot plan.
5. Validation metrics and kill criteria.

## Stop Conditions

Stop only when every remaining item is blocked by owner decision, PHI/compliance approval, physical-device access, credentials, paid/destructive approval, or direct-main push conflict.

If stopping, update all state docs and end the report with:

```text
NEXT LOOP PROMPT:
/goal Run the autonomous loop from MASTER_GOAL_PROMPT.md on origin/main. Continue from the next unmet CaseProof platform roadmap slice.
```
