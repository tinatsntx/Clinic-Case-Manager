# Vision Goal Loop Status

Generated: 2026-06-19

This is the live scoreboard for `VISION.md`, `MASTER_GOAL_PROMPT.md`, `docs/caseproof-platform-roadmap.md`, and the legacy CCM parity backlog. Update it after every pushed slice before choosing the next unmet goal.

Sensitive evidence rule: do not paste or attach PHI, patient identifiers, case photos, OCR dumps, notes, screenshots, raw logs, backups, exports, secrets, tokens, JWTs, credentialed URLs, database URLs, or real account identifiers. Use metadata-only proof such as route names, test names, commit SHAs, CI run IDs, safe status codes, count summaries, and PASS/FAIL results.

Status values for parity evidence: `complete`, `partial`, `blocked by browser/device constraint`, `blocked by owner/safety gate`, or `intentionally iOS-only`.

## Current CaseProof Platform Loop

- 2026-06-18 docs-only compass update landed the CaseProof Platform direction into `VISION.md`, `MASTER_GOAL_PROMPT.md`, `docs/caseproof-platform-roadmap.md`, `docs/account-isolation-and-lab-routing-contract.md`, and `docs/caseproof-ai-case-packet-review-contract.md`.
- 2026-06-18 pure CaseProof platform contract ladder is now complete through the routing decision layer. The contract inventory lives in `docs/caseproof-platform-contract-index.md`; the discoverability-only barrel is `sync-backend/src/platform/index.ts`.
- 2026-06-18 account persistence contract scaffolding is now defined in `sync-backend/src/platform/accountPersistenceContract.ts`, `sync-backend/tests/platformAccountPersistenceContract.test.ts`, and `docs/caseproof-account-persistence-contract.md`.
- 2026-06-18 accounts-only migration readiness package is now defined in `docs/caseproof-accounts-migration-readiness.md`, `docs/caseproof-accounts-migration-owner-review.md`, and `sync-backend/tests/caseproofAccountsMigrationReadinessDocs.test.ts`.
- 2026-06-19 Phase 1 CaseProof accounts SQL is implemented as `sync-backend/src/db/migrations/018_caseproof_accounts.sql`, creating only `caseproof_accounts` and `caseproof_account_memberships`; restore-drill proof now compares both counts. No route, auth behavior, UI, runtime write/read, seed, storage, public-link, attachment, AI, external exchange, sending, or production PHI behavior is enabled.
- 2026-06-19 `CASEPROOF_ACCOUNTS_ENABLED` is now parsed as a disabled runtime gate and required false in both production preflight and the PHI gate. It gates the approved internal read-only account-scope endpoint; production and PHI gates still require it false.
- 2026-06-19 pure account store contract and mappers are defined in `sync-backend/src/platform/caseProofAccountStoreContract.ts`, `sync-backend/tests/platformAccountStoreContract.test.ts`, and `docs/caseproof-account-store-contract.md`. The contract module is row-fixture-only and adds no runtime reads/writes, auth behavior, routes, UI, config, preflight, PHI gate, or SQL.
- 2026-06-19 test-only memory account store proof is defined in `sync-backend/tests/helpers/memoryCaseProofAccountStore.ts`, `sync-backend/tests/platformAccountStoreMemory.test.ts`, and `docs/caseproof-account-store-memory-proof.md`. It proves active lookup, soft-delete filtering, duplicate membership fail-closed behavior, and VA/doctor/lab/demo separation with synthetic fixtures only; it is not exported from production code and adds no Postgres queries, runtime reads/writes, auth behavior, routes, UI, config, preflight, PHI gate, or SQL.
- 2026-06-19 Postgres account store implementation planning and owner-review docs are defined in `docs/caseproof-postgres-account-store-plan.md`, `docs/caseproof-postgres-account-store-owner-review.md`, and `sync-backend/tests/caseproofPostgresAccountStorePlanDocs.test.ts`. Tina approved the narrow implementation slice, and `sync-backend/src/platform/caseProofPostgresAccountStore.ts` now adds only read-only Postgres lookups with tests in `sync-backend/tests/platformPostgresAccountStore.test.ts`. A later exact approval wires it only to the disabled account-scope endpoint; it adds no UI, auth behavior, config, preflight, PHI gate, SQL migration, writes, seed data, production flag enablement, or PHI behavior.
- 2026-06-19 `sync-backend/tests/caseproofPostgresAccountStoreBoundary.test.ts` now statically proves the read-only Postgres adapter is wired only through `sync-backend/src/app.ts` for the approved account-scope endpoint, is not exported through the platform barrel, exposes only the approved `/v1/caseproof/account-scopes` route, keeps `CASEPROOF_ACCOUNTS_ENABLED` false/default-false in production gates, has no write SQL, and targets only `caseproof_accounts` and `caseproof_account_memberships`.
- 2026-06-19 account-scope endpoint implementation is approved and complete in `sync-backend/src/routes/caseProofAccountScopes.ts`, with docs in `docs/caseproof-account-scope-endpoint-plan.md` and `docs/caseproof-account-scope-endpoint-owner-review.md`, plus route/static tests in `sync-backend/tests/caseproofAccountScopeRoutes.test.ts` and `sync-backend/tests/caseproofAccountScopeEndpointPlanDocs.test.ts`. It adds only disabled-by-default backend `GET /v1/caseproof/account-scopes`, authenticated actor lookup, and response fields `accountId`, `accountKind`, `userId`, `membershipRole`.
- 2026-06-19 read-only web account-scope display implementation is approved and complete in Settings. It adds only `listCaseProofAccountScopes`, Settings-only loading, and a read-only table for `accountId`, `accountKind`, `userId`, and `membershipRole`; 404/403 stays hidden, empty arrays show an empty state, no route/navigation/account switcher/active-account persistence/case authorization/write path/production flag/PHI behavior is added.
- 2026-06-19 web account-scope display planning and implementation records are defined in `docs/caseproof-web-account-scope-display-plan.md`, `docs/caseproof-web-account-scope-display-owner-review.md`, and `sync-backend/tests/caseproofWebAccountScopeDisplayPlanDocs.test.ts`. The implemented Settings display is read-only and limited to the four minimized backend scope fields; no account switcher, active-account state, backend changes, routes, auth changes, writes, local/session account-scope persistence, production flag enablement, or PHI behavior is added.
- 2026-06-19 Slice 27 hardens the read-only web account-scope display with web/runtime-shape tests and `sync-backend/tests/caseproofWebAccountScopeDisplayBoundary.test.ts`. The guard proves the Settings section remains field-exact, account-switching-control-free, storage-free, route-free, query-free, not account switching, not active-account selection, not case/lab/packet-aware, and still blocked by production/PHI gates requiring `CASEPROOF_ACCOUNTS_ENABLED=false`.
- 2026-06-19 Slice 28 adds the pure, unwired `sync-backend/src/platform/accountScopeSelection.ts` contract with tests in `sync-backend/tests/platformAccountScopeSelection.test.ts` and docs in `docs/caseproof-account-scope-selection-contract.md`. It defines accountId-only selection from already-available scopes, fails closed on duplicate/invalid/missing scopes, returns frozen minimized scope copies, and explicitly does not add UI switching, active-account runtime state, storage, routes, auth changes, case/lab/packet authorization, production enablement, or PHI behavior.
- 2026-06-19 Slice 29 adds a Settings-only, read-only account-scope selection preview using `web/src/domain/caseProofAccountScopeSelection.ts`. The preview is in-memory React state only, resets on navigation/refresh, does not affect API calls, case filtering, auth/session, routing, backend behavior, storage, URL state, production flags, or PHI behavior, and its copy says it does not switch accounts or change case access.
- 2026-06-19 Slice 30 hardens the Settings-only account-scope preview boundary with additional App/static/docs tests. Preview clicks now have explicit proof of no additional backend API calls, no storage writes/removals, no URL or history-state changes, no route/auth/session/case-filtering behavior, no case/lab/packet visibility coupling, and fail-closed visual behavior for polluted or duplicate scope inputs.
- 2026-06-19 Slice 31 plans future real account switching / active account selection in `docs/caseproof-active-account-selection-plan.md`, `docs/caseproof-active-account-selection-owner-review.md`, and `sync-backend/tests/caseproofActiveAccountSelectionPlanDocs.test.ts`. It is docs/static tests only: real active-account selection is marked authorization-sensitive, first future implementation must be non-authorizing and in-memory only, and runtime files remain free of active-account state, switching behavior, account-scoped requests, case filtering, storage/URL selection, backend changes, writes, production flags, and PHI behavior.
- 2026-06-19 Slice 32 adds the pure, unwired `web/src/domain/caseProofActiveAccountState.ts` helper with tests in `web/src/test/caseProofActiveAccountState.test.ts` and `sync-backend/tests/caseproofWebActiveAccountStateBoundary.test.ts`. It is in-memory only, selects by `accountId` through the existing selection helper, returns frozen minimized four-field copies, supports safe clear states, and remains unwired from App, Settings, routes, API calls, backend behavior, storage/URL state, authorization, case filtering, writes, production flags, and PHI behavior.
- 2026-06-19 Slice 33 plans future account-scoped authorization in `docs/caseproof-account-scoped-authorization-plan.md`, `docs/caseproof-account-scoped-authorization-owner-review.md`, and `sync-backend/tests/caseproofAccountScopedAuthorizationPlanDocs.test.ts`. It is docs/static tests only: backend-verified actor identity, active membership checks, spoofed-header rejection, account-kind/synthetic matching, platform-admin non-bypass behavior, and account-scoped case prerequisites are documented, while runtime authorization enforcement remains not started.
- 2026-06-19 Slice 34 plans future schema-only migrations in `docs/caseproof-future-schema-migration-plan.md`, `docs/caseproof-future-schema-migration-owner-review.md`, and `sync-backend/tests/caseproofFutureSchemaMigrationPlanDocs.test.ts`. It is docs/static tests only: Phase 1 remains the only approved CaseProof SQL boundary, later lab/packet/draft/routing/attachment/AI/public-link tables require exact owner approval, and no later CaseProof migration exists yet.
- 2026-06-19 Slice 35 plans future production migration execution in `docs/caseproof-production-migration-execution-plan.md`, `docs/caseproof-production-migration-execution-owner-review.md`, and `sync-backend/tests/caseproofProductionMigrationExecutionPlanDocs.test.ts`. It is docs/static tests only: production migration execution requires exact environment/database, migration filenames, approved window, backup/restore proof, preflight/PHI gate PASS results, rollback/support owners, and proof that migration approval variables are cleared afterward.
- 2026-06-19 Slice 36 prepares the future lab directory migration owner-review package in `docs/caseproof-lab-directory-migration-readiness.md`, `docs/caseproof-lab-directory-migration-owner-review.md`, and `sync-backend/tests/caseproofLabDirectoryMigrationReadinessDocs.test.ts`. It is docs/static tests only: the future migration is documented as `019_caseproof_lab_directory.sql` for table `caseproof_lab_directory_entries`, the exact future approval phrase is concrete, and no SQL migration, schema change, restore-drill code, route, store method, service wiring, UI, auth/config behavior change, write, seed, production enablement, or PHI behavior is added.
- 2026-06-19 Slice 37 adds the pure future lab-directory persistence row contract and mappers in `sync-backend/src/platform/labDirectoryPersistenceContract.ts`, with tests in `sync-backend/tests/platformLabDirectoryPersistenceContract.test.ts` and docs in `docs/caseproof-lab-directory-persistence-contract.md`. It maps the planned `caseproof_lab_directory_entries` row shape into the existing pure `LabDirectoryEntry` contract and adds no SQL migration, schema change, Postgres store implementation, route, service wiring, UI, auth/config behavior change, runtime read/write, seed, production enablement, or PHI behavior.
- 2026-06-19 Slice 38 adds a test-only memory lab-directory store proof in `sync-backend/tests/helpers/memoryCaseProofLabDirectoryStore.ts`, with tests in `sync-backend/tests/platformLabDirectoryMemory.test.ts` and docs in `docs/caseproof-lab-directory-memory-proof.md`. It proves synthetic lookup behavior using the Slice 37 mappers, account-boundary filtering, duplicate-ID fail-closed behavior, deleted/invalid row exclusion, and display-name non-identity while adding no production export, SQL migration, schema change, Postgres store implementation, route, service wiring, UI, auth/config behavior, runtime read/write, seed, production enablement, or PHI behavior.
- 2026-06-19 Slice 39 adds docs/static guardrails for a future read-only Postgres lab-directory store in `docs/caseproof-postgres-lab-directory-store-plan.md`, `docs/caseproof-postgres-lab-directory-store-owner-review.md`, and `sync-backend/tests/caseproofPostgresLabDirectoryStorePlanDocs.test.ts`. It documents future read-only methods, `created_by_account_id` boundary predicates, pure mapper reuse, explicit column-list requirements, owner approval language, and no global ID lookup while adding no implementation, SQL migration, schema change, runtime route, service wiring, UI, auth/config behavior, runtime read/write, seed, production enablement, or PHI behavior.
- 2026-06-19 Slice 40 adds docs/static guardrails for future internal read-only lab-directory API routes in `docs/caseproof-lab-directory-api-plan.md`, `docs/caseproof-lab-directory-api-owner-review.md`, and `sync-backend/tests/caseproofLabDirectoryApiPlanDocs.test.ts`. It documents future route candidates, minimized DTO fields, active-account boundary behavior, future planning-only flag name, owner approval language, and static absence of routes/web client/config flags while adding no implementation, SQL migration, schema change, Postgres store, runtime route, web API client, UI, auth/config behavior, runtime read/write, seed, production enablement, or PHI behavior.
- These updates remain dark by default unless the existing disabled backend endpoint is enabled in a safe environment: no account switching, account-scoped case authorization, writes, production migration runs, public/no-login links, attachment/photo handling, sending, AI execution, external lab sharing, production flag enablement, or production PHI paths are enabled.

### CaseProof Contract Ladder (Complete)

- Docs-first platform vision, roadmap, and autonomous loop prompt.
- Account isolation and lab-routing contracts.
- CDL-to-CasePacket adapter.
- CaseProof requirement templates.
- Packet review and missing-info draft contracts.
- AI case-review contract stubs and not-run results.
- Lab directory contracts for verified CaseProof, unmanaged, and in-house labs.
- Routing decision integration combining account scope, lab directory, packet, and template review while preserving human-review/no-autosend/no-production-approval invariants.

### Runtime Gate Ladder

- Account persistence row contract: complete.
- Accounts-only schema migration: complete as `018_caseproof_accounts.sql`; runtime behavior is still dark.
- Accounts runtime flag: complete as disabled `CASEPROOF_ACCOUNTS_ENABLED`; production/PHI gates require it false.
- Account store contract: complete as pure read-only interface, mapper tests, and test-only memory proof; no production implementation is wired.
- Postgres account store implementation: complete as a read-only adapter for `getAccountById`, `listMembershipsForUser`, and `getMembership`; static boundary guard complete; the only runtime consumer is the approved disabled account-scope endpoint.
- Read-only internal account-scope endpoint: complete as disabled-by-default backend route using the authenticated actor user ID and returning only minimized account-scope fields.
- Read-only internal web proof: complete narrowly as a Settings-only read-only account-scope display with Slice 27 boundary hardening, Slice 29 read-only preview selection, and Slice 30 preview-boundary proof; no route, account switching, active-account runtime state, writes, production enablement, or PHI behavior.
- Active account selection contract: complete as a pure/unwired accountId-only selection helper with no runtime or web integration.
- Active account selection planning: complete as docs/static guard only; real switching remains authorization-sensitive and owner-gated.
- Web active account state helper: complete as a pure/unwired in-memory domain helper; no App-level active-account runtime state, switcher UI, persistence, backend request scoping, authorization, case filtering, writes, production enablement, or PHI behavior.
- Auth and account-scoped authorization design: complete as docs/static guard only; runtime enforcement, account-scoped case filtering, auth integration changes, platform-admin surfaces, production enablement, and PHI behavior remain not started.
- Future schema-only migration design: complete as docs/static guard only; no later CaseProof SQL migration, runtime store, route, write, seed, production migration run, production enablement, or PHI behavior is approved.
- Lab directory migration readiness package: complete as docs/static guard only; future `019_caseproof_lab_directory.sql` and `caseproof_lab_directory_entries` approval language is documented, but no SQL migration, schema change, restore-drill code, runtime behavior, production enablement, or PHI behavior is approved.
- Lab directory persistence row contract and mapper: complete as pure platform code only; no SQL migration, Postgres store implementation, runtime route, runtime read/write, UI, production enablement, or PHI behavior is approved.
- Lab directory memory proof: complete as test-helper-only fixtures and tests; no production export, SQL migration, Postgres store implementation, runtime route, runtime read/write, UI, production enablement, or PHI behavior is approved.
- Postgres lab directory store implementation plan: complete as docs/static guard only; no Postgres store implementation, SQL migration, runtime route, runtime read/write, UI, production enablement, or PHI behavior is approved.
- Lab directory API route plan: complete as docs/static guard only; no runtime route, web API client, config flag, runtime read/write, UI, production enablement, or PHI behavior is approved.
- Production migration execution design: complete as docs/static guard only; no production migration run, config/env change, migration approval variable change, route, UI, runtime read/write, seed, production flag enablement, or PHI behavior is approved.
- Feature-flag and config design.
- Production preflight and PHI gate additions.
- Route manifest and disabled-route proof.
- Verified-lab onboarding and live-lookup gate.
- Human-review UI proof.
- External exchange and send gate.
- No-login/public-link contract.
- Attachment/photo contract.
- AI runtime gate.
- Limited pilot gate.

Slice 11 planning docs define this runtime-gate ladder in `docs/caseproof-runtime-gate-plan.md`, with supporting account persistence, schema migration, production gate, and risk-register plans. Slice 13 added the pure account persistence row contract. Slice 14 added the accounts-only migration owner-review package and static docs guard. Slice 15 adds the approved schema-only account and membership migration plus restore-drill count checks. Slice 16 adds disabled config/preflight/PHI-gate enforcement for `CASEPROOF_ACCOUNTS_ENABLED`. Slice 17 adds pure read-only account store contracts and mappers. Slice 20 adds the approved read-only Postgres account store adapter without wiring it into runtime. Slice 21 adds static boundary hardening around that adapter. Slice 22 adds the read-only internal account-scope endpoint owner-review plan and pre-implementation static route guard. Slice 23 adds the exact owner-approved disabled backend account-scope endpoint and updates the guard to allow exactly that route. Slice 24 hardens the endpoint boundary without adding feature behavior. Slice 25 plans a future read-only web account-scope display and statically proves no web client/UI/persistence exists yet. Slice 26 implements that display only in Settings with minimized fields and no account switching. Slice 27 hardens the web display tests and static guard without changing runtime behavior. Slice 28 adds a pure, unwired account-scope selection contract without runtime/web integration. Slice 29 adds a Settings-only read-only preview choice without persistence, API impact, or account switching. Slice 30 hardens the preview boundary. Slice 31 plans future real active-account selection as docs/static guards only. Slice 32 adds the pure, unwired web active-account state helper without App-level runtime state or UI. Slice 33 plans future account-scoped authorization as docs/static guards only. Slice 34 plans future schema-only migrations as docs/static guards only. Slice 35 plans future production migration execution as docs/static guards only. Slice 36 prepares the future lab directory migration readiness package as docs/static guards only. Slice 37 adds pure lab-directory persistence row contracts and mappers without SQL or runtime wiring. Slice 38 adds a test-only memory lab-directory store proof without production export, SQL, or runtime wiring. Slice 39 plans the future read-only Postgres lab-directory store without implementation. Slice 40 plans future read-only internal lab-directory API routes without implementation. Account-scoped case authorization runtime enforcement, later SQL migrations, production migration runs, writes, production flag enablement, and PHI behavior remain not started.

Current stop condition: Phase 1 SQL, the disabled accounts runtime flag, the read-only account store contract, the test-only memory proof, the read-only Postgres account store adapter, the static Postgres adapter boundary guard, the approved disabled internal account-scope endpoint, the read-only Settings account-scope display, Slice 27 web display boundary hardening, Slice 28 pure account-scope selection contract, Slice 29 Settings-only read-only preview selection, Slice 30 preview-boundary hardening, Slice 31 active-account selection planning, Slice 32 pure unwired web active-account state helper, Slice 33 account-scoped authorization design, Slice 34 future schema migration design, Slice 35 production migration execution design, Slice 36 lab directory migration readiness, Slice 37 pure lab-directory persistence row mappers, Slice 38 test-only lab-directory memory proof, Slice 39 Postgres lab-directory store implementation planning, and Slice 40 lab-directory API route planning have landed. Do not add later CaseProof migrations, production migration runs, additional runtime store wiring, additional routes, additional UI beyond the approved preview, additional web API client methods, account switching, App-level active-account runtime state, account-scoped authorization runtime enforcement, account-scoped case filtering, account-scoped backend requests, auth changes, additional config parsing, feature flags, public links, sending, uploads, storage, AI calls, live lab lookup, writes, seed data, production flag enablement, or PHI behavior until Tina explicitly approves that exact next slice.

## Vision Goal Backlog

| Priority | Goal | Status | Blocker | Next smallest safe slice | Tests needed | Web parity | iOS parity | Phone-browser parity |
|---:|---|---|---|---|---|---|---|---|
| 1 | Autonomous Codex completion loop | partial | None | Keep this scoreboard and `CHATGPT_CODEX_HANDOFF.md` updated after every pushed slice. | `git diff --check`; changed-file secret/PII scan | partial | partial | partial |
| 2 | Mobile web/PWA fallback | partial | Local production-preview and deployed custom-domain PWA app-shell proof exist; physical install prompt/device proof and full offline operations are not claimed. | Repeat on an owner-approved phone if true-device install prompt/offline evidence is required; otherwise move to the next unmet vision gap. | Web tests/build if runtime changes; browser overflow probe when UI changes | partial | complete | partial |
| 3 | Quick case capture | partial | True physical-device browser proof is not recorded beyond local phone-width automation. | Repeat quick-capture create/edit/archive on owner-approved phone browser if true-device evidence is required. | `cd web && npm test`; mobile browser smoke if UI changes | partial | complete | partial |
| 4 | CDL case tracking | partial | Web proof now covers a configurable 11-workday global CDL overdue rule, case-type overrides, requested-return feasibility warnings, CN-style case-number search from the default Attention queue, and live custom-domain static asset deployment. Native iOS parity now has hosted CI proof for the same central policy/settings/warnings slice. True physical phone-browser proof is not claimed. | Choose owner-approved physical phone-browser proof for the CDL follow-up flow if required, otherwise move to the next unmet vision gap. | Targeted web/backend tests if shared contracts change; Swift compile/tests through CI for native changes; mobile/browser smoke when web UI changes | partial | partial | partial |
| 5 | In-House Lab tracking | partial | Row-level lab sync writers, commit import, web editing, and true physical phone proof are not implemented. | Keep lab sync/commit/session routes disabled while the dry-run endpoint remains admin-only, count-only, and gated by `LAB_WORKLOG_IMPORT_ENABLED`; next lab write behavior requires a separate reviewed slice. | `cd sync-backend && npm test -- labWorkLogImportPlanner labWorkLogContract labWorkLogRoutes labWorkLogMigration postgresStore dbRestoreDrill inHouseLabWorkflowDocs iphoneBackupImportDocs`; full backend tests/build after route changes | partial | partial | partial |
| 6 | Doctor daily reports | partial | True device/browser coverage is not recorded beyond local mobile-width browser proof. | If required, repeat doctor report review/copy/download proof on owner-approved iPhone Safari or Android Chrome. | `cd web && npm test`; mobile browser smoke | partial | complete | partial |
| 7 | Safe import and sync | partial | PHI/device/backend/account gates remain safety-sensitive. | Keep sync changes behind explicit gates and record device/backend/account scope for every proof. | Affected backend/web/iOS tests; log/secret scans | partial | partial | partial |
| 8 | Executive reporting | partial | Web has the read-only Executive Report route with local desktop/mobile-width proof and hosted Web Sync CI proof. The backend now has a tested clinic-timezone report engine plus a flag-gated read-only admin `GET /v1/reports/executive` (404 behind default-false `EXECUTIVE_REPORT_API_ENABLED`; preflight/PHI gate require it false). Report-run/metric history, web email delivery, row-level lab executive history, production flag enablement, live-asset deploy proof, and physical phone proof remain missing and are owner-gated. | Owner decision: approve enabling the report API in an environment, approve a production web deploy for live-asset proof, or provide physical-device proof; no further owner-independent slice is identified. | `cd sync-backend && npm test -- reporting`; `cd web && npm test`; browser overflow proof after UI changes | partial | partial | partial |
| 9 | Security by default | partial | Owner/business gates and proof discipline remain ongoing. | Keep sensitive evidence out of docs, logs, screenshots, and commits; scan every changed slice. | Secret/PII scan; affected security tests | partial | partial | partial |
| 10 | Production PHI readiness | blocked by owner/safety gate | Requires owner/business GO for BAA/HIPAA/vendor posture, pilot scope, backup/log ownership, rollback owner, and final preflight. | Wait for owner/business confirmations before any new PHI-entry gate claim. | Final PHI preflight only after owner inputs | partial | partial | partial |
| 11 | Handoff/state durability | partial | Handoff must stay current across future slices. | Add a concise implementation-log entry after each pushed commit. | `git diff --check`; changed-file secret/PII scan | partial | partial | partial |

## Mobile Web / PWA Fallback Matrix

Use this matrix to make "web fallback" measurable. Operational parity means the browser can support the clinic job safely; it does not require copying every iOS implementation detail.

| Workflow | Current safe evidence | Web status | Phone-browser status | PWA/offline status | Next proof needed |
|---|---|---|---|---|---|
| Dashboard and operations snapshot | Web dashboard and report-route tests exist; prior browser QA confirmed report navigation at desktop and mobile width. | partial | partial | partial | Record snapshot/source-label behavior at 390x844 and 430x932. |
| Quick case capture | 2026-06-08 Playwright CLI local mobile-width proof passed for required fields, save path, report/queue placement, edit, and archive cleanup with zero overflow at 360x800, 390x844, and 430x932. | partial | partial | partial | Repeat on owner-approved physical phone browser if true-device evidence is required. |
| CDL case list, detail, search, and status | 2026-06-08 Playwright CLI local mobile-width proof passed for saved case detail, search, provider/status filters, quick Review/At CDL filters, edit-form status changes, and zero overflow at 360x800, 390x844, and 430x932. | partial | partial | partial | Repeat on owner-approved physical phone browser if true-device evidence is required. |
| Receive, complete, and rework | 2026-06-08 Playwright CLI local mobile-width proof passed for `Receive + close`, `Receive + rework`, report refresh counts, copy/download controls, and zero overflow at 360x800, 390x844, and 430x932. | partial | partial | partial | Repeat on owner-approved physical phone browser if true-device evidence is required. |
| CDL late-case report and follow-up | 2026-06-08 local + hosted CI proof covers web/backend sync contract fields for last request, CDL response summary, promised return, recheck-after, and recorded-at; report suppression held a late case until the eligible recheck date and re-included it afterward; detail/form pages showed the hold trail with zero overflow at 390x844; Web Sync CI, iOS Tests, and Build iOS IPA passed on the implementation SHA. A later web Reports slice added a dedicated `CDL Late Request` outbound body: eligible synthetic late rows appeared in the outgoing request, held rows were omitted from that body, and held rows remained visible in the internal `Follow-up holds` queue with zero overflow at 1281x926 and 390x844. 2026-06-09 local browser proof covers the web 11-workday global rule, case-type override controls, requested-return feasibility warning path, and CN-style case-number search from the default Attention queue with zero overflow at 1280-wide and 390x844. Live custom-domain asset proof now shows the new turnaround/search UI in the deployed bundle. The native iOS implementation now has a central 11-workday policy service, Settings overrides, average-based requested-return warnings, tests, and hosted iOS CI proof on SHA `3379328277bca093884d599f738ee177c8afb08a`. Earlier mobile proof covered report review/copy/download/open-detail at 360x800, 390x844, and 430x932. | partial | partial | partial | Repeat owner-approved phone-browser proof if true-device evidence is required. |
| Doctor daily reports | 2026-06-08 Playwright CLI local mobile-width proof passed for doctor report filters/content, late sections, copy/download controls, and zero overflow at 360x800, 390x844, and 430x932. | partial | partial | partial | Repeat on owner-approved physical iPhone Safari or Android Chrome if true-device evidence is required. |
| Executive reporting | `docs/executive-reporting-parity-map.md` maps iOS executive PDF/brief/delivery to the new web read-only Executive Report MVP. Web now has period CDL metrics, source labels, latest iPhone snapshot lab cards, generated action text, copy/download text controls, and local Playwright proof at 1280x900 and 390x844 with zero overflow. Backend report/export/history APIs, web email delivery, row-level lab executive history, and physical phone proof remain missing. | partial | partial | partial | Record hosted CI/deploy/live-asset proof for the web MVP; repeat on owner-approved physical phone if true-device evidence is required. |
| iPhone backup import and one-time upload bridge | Runbooks and synthetic smoke paths exist, with owner/device proof constraints documented. | partial | partial | blocked by owner/safety gate | Keep proof owner-approved, non-PHI, and metadata-only. |
| Two-way iPhone/web sync | Physical iPhone synthetic sync proof exists; production enablement remains scoped by owner approval and gates. | partial | partial | blocked by owner/safety gate | Record each device/backend/account approval separately before any real-data claim. |
| True PWA install/offline fallback | 2026-06-08 production-preview proof passed: manifest linked/fetched, service worker active and controlling the page, offline navigation loaded the app shell, and cache inspection showed no `/v1/` or `/auth/` entries. 2026-06-09 deployed custom-domain proof passed against `https://www.cliniccasemanager.app`: root and manifest returned HTTP `200`, service worker was active and controlling after reload, Chrome reported no installability errors, offline navigation loaded the app shell, cache inspection showed no `/v1/` or `/auth/` entries, and same-origin `/v1/me` plus `/auth/callback` responses were not served by the service worker. | partial | partial | partial | Repeat on owner-approved phone if true-device install prompt evidence is required. |
| In-House Lab tracking | `docs/in-house-lab-workflow-contract.md` defines the iOS state model, required fields, queues/reports, and safety exclusions. `docs/in-house-lab-row-sync-contract.md` defines the future row-level web/backend projection and explicitly excludes notes, card photos, raw scan/OCR evidence, image payloads, full backup packages, and raw timing storage strings. `docs/in-house-lab-runtime-plan.md` defines the disabled flags, planned routes, storage columns, import/sync behavior, metadata-only audit actions, web read-only sequence, and tests required before enabled routes/tables. `sync-backend/src/validation/labWorkLog.ts` adds strict backend validation/types for that projection. Production preflight and PHI production gate scripts now require `LAB_WORKLOG_SYNC_ENABLED=false`, `LAB_WORKLOG_IMPORT_ENABLED=false`, and `LAB_WORKLOG_IMPORT_SESSION_ENABLED=false` unless `LAB_WORKLOG_OWNER_APPROVED_WINDOW=true` records a separate owner-approved lab row window. `sync-backend/src/db/migrations/008_lab_work_logs.sql` adds a schema-only `lab_work_logs` table for approved projection columns and indexes, while the restore drill now compares `lab_work_logs` counts. `PostgresCaseStore` now exposes an isolated `LabWorkLog` mapper/store seam with approved projection-field tests. `LabWorkLogImportPlanner` classifies projected lab row dry-runs into count-only accepted/conflict/skipped/rejection summaries, and the admin dry-run route is now wired behind `LAB_WORKLOG_IMPORT_ENABLED`; sync/commit/session routes still return 404. The web has a read-only `In-House Lab` operations view linked from sidebar/dashboard and fed only by existing iPhone dashboard snapshot counts; Playwright proof passed at 360x800, 390x844, 430x932, and 1280x900 with zero horizontal overflow. | partial | partial | partial | Keep lab sync/commit/session routes disabled while the dry-run endpoint remains admin-only, count-only, and gated by `LAB_WORKLOG_IMPORT_ENABLED`; next lab write behavior requires a separate reviewed slice. |

## Phone-Browser Smoke Checklist

Run this checklist with synthetic data or approved non-sensitive metadata only. Do not capture screenshots that contain sensitive data.

| Area | Required check | Evidence to record |
|---|---|---|
| Devices and browsers | iPhone Safari, iPhone Chrome, Android Chrome, desktop Chrome or Edge fallback. | Browser, viewport, route name, PASS/FAIL. |
| Viewports | At minimum 390x844, 430x932, and 360x800 for responsive QA. | `documentOverflowPx`, `bodyOverflowPx`, visible route, PASS/FAIL. |
| Authentication and roles | Confirm viewer/operator/admin behavior only where the environment is approved for that role. | Role label or safe role name, route, expected access result. |
| Navigation | Dashboard, Cases, Doctors, Reports, Settings, and any admin-only path touched by the slice. | Route names and whether primary actions are reachable. |
| Quick capture | Required fields, validation, save, edit, archive or cleanup path. | Synthetic case count before/after and PASS/FAIL. |
| CDL tracking | Create/edit, receive, complete, rework, late report, and detail summary. | Count summaries and route names only. |
| Reports | Doctor report review, late sections, copy/download controls, and no automatic email send unless intentionally enabled. | Report route, selected doctor/status counts, PASS/FAIL. |
| Touch layout | Buttons, segmented controls, filters, and menus fit without clipped text or overlap. | Viewport and any safe component label that failed. |
| PWA/offline | Manifest link, service-worker registration, install prompt behavior, and offline behavior if implemented. | Boolean capability results and PASS/FAIL. |
| Privacy | Console/log output does not expose tokens, raw payloads, patient identifiers, screenshots, or credentialed URLs. | "Sensitive-pattern scan passed" plus scan command name. |

Suggested browser probe for runtime UI slices:

```js
({
  path: location.pathname,
  viewport: `${innerWidth}x${innerHeight}`,
  documentOverflowPx: document.documentElement.scrollWidth - innerWidth,
  bodyOverflowPx: document.body.scrollWidth - innerWidth,
  hasManifest: !!document.querySelector('link[rel="manifest"]'),
  hasServiceWorkerApi: "serviceWorker" in navigator
})
```

Suggested service-worker probe:

```js
await navigator.serviceWorker?.getRegistrations?.()
```

### 2026-06-08 Mobile-Width Proof

Metadata-only local browser proof passed against `http://localhost:5173` with the sync backend on `http://127.0.0.1:8788`.

| Viewport | Routes proven | Functional checks | Overflow result |
|---|---|---|---|
| 360x800 | New Case, Reports, case detail, CDL Cases | Synthetic quick capture saved; report title/doctor/late/at-CDL content present; copy/download/open-detail controls visible; saved case visible on detail and list. | `documentOverflowPx=0`, `bodyOverflowPx=0`, visible offscreen count `0` on all checked routes. |
| 390x844 | New Case, Reports, case detail, CDL Cases | Synthetic quick capture saved; report title/doctor/late/at-CDL content present; copy/download/open-detail controls visible; saved case visible on detail and list. | `documentOverflowPx=0`, `bodyOverflowPx=0`, visible offscreen count `0` on all checked routes. |
| 430x932 | New Case, Reports, case detail, CDL Cases | Synthetic quick capture saved; report title/doctor/late/at-CDL content present; copy/download/open-detail controls visible; saved case visible on detail and list. | `documentOverflowPx=0`, `bodyOverflowPx=0`, visible offscreen count `0` on all checked routes. |

Validation paired with the proof: `cd web && npm test`, `cd web && npm run build`, `cd sync-backend && npm test -- api cdlCaseSync`, `cd sync-backend && npm test -- docs`, `git diff --check`, and added-line sensitive-pattern scan all passed.

### 2026-06-08 PWA Capability Proof

Metadata-only local production-preview proof passed against `http://localhost:4173` after `cd web && npm run build`.

| Capability | Result |
|---|---|
| Manifest | `/manifest.webmanifest` linked from built `index.html`, fetched with HTTP success, app name `Clinic Case Manager`, display `standalone`, start URL `/`, scope `/`, one 1024x1024 icon. |
| Service worker | `/sw.js` registered in production preview with scope `http://localhost:4173/`, active worker present, page controlled after reload. |
| Offline app shell | With browser network offline, navigation to `/pwa-offline-probe` loaded the Clinic Case Manager app shell from cached `/index.html` with no navigation error. |
| Sensitive cache boundary | Cache inspection found `ccm-app-shell-v1` entries for shell/static assets only and `hasApiOrAuthCache=false`; `/v1/` and `/auth/` are bypassed by the worker. |

Validation paired with the proof: `cd web && npm test`, `cd web && npm run build`, built artifact checks for `dist/manifest.webmanifest` and `dist/sw.js`, Playwright production-preview PWA probe, cache-entry inspection, and Web Sync CI run `27155091635` all passed.

### 2026-06-09 Live Custom-Domain PWA Capability Proof

Metadata-only live browser proof passed against `https://www.cliniccasemanager.app` in an isolated unauthenticated browser context. No screenshots, tokens, PHI, patient identifiers, raw payloads, credentialed URLs, or account identifiers were captured.

| Capability | Result |
|---|---|
| Web root and manifest | Web root returned HTTP `200`; `/manifest.webmanifest` returned HTTP `200` with app name `Clinic Case Manager`, short name `CCM`, display `standalone`, start URL `/`, scope `/`, and one 1024x1024 icon. |
| Service worker | Service worker API was available; worker scope was `https://www.cliniccasemanager.app/`; active state was `activated`; page was controlled before and after reload. |
| Offline app shell | With browser network offline, navigation to `/pwa-offline-probe` returned HTTP `200` and loaded the Clinic Case Manager app shell from cache. |
| Sensitive cache boundary | Cache inspection found `ccm-app-shell-v1` entries for shell/static assets only, including `/`, `/index.html`, `/manifest.webmanifest`, `/ccm-logo.png`, and built CSS/JS assets; `hasApiOrAuthCache=false`. |
| Service-worker bypass | Same-origin fetches to `/v1/me` and `/auth/callback` returned HTTP `200` from the network with `fromServiceWorker=false`; Chrome installability errors were empty. |
| Layout and console | Offline shell route at `1280x720` had `documentOverflowPx=0`, `bodyOverflowPx=-15`, and zero captured console warnings/errors. |

Validation paired with the proof: temporary Playwright browser probe in an isolated temp npm sandbox, direct service-worker/cache inspection, direct service-worker bypass response inspection for `/v1/` and `/auth/`, `git diff --check`, and changed-line sensitive-pattern scan all passed.

### 2026-06-08 Quick-Capture Edit/Cleanup Proof

Metadata-only local browser proof passed against `http://localhost:5173` with the sync backend on `http://127.0.0.1:8788` using dev admin access and synthetic cases only.

| Viewport | Routes proven | Functional checks | Overflow result |
|---|---|---|---|
| 360x800 | New Case, case detail, Edit CDL Case, archived CDL Cases list | Synthetic quick capture saved; Edit and Archive controls visible; edited case type/product appeared on detail; Archive returned to Cases and the archived synthetic row was absent from active search results. | `documentOverflowPx=0`, `bodyOverflowPx=0`, visible offscreen count `0` on all checked routes. |
| 390x844 | New Case, case detail, Edit CDL Case, archived CDL Cases list | Synthetic quick capture saved; Edit and Archive controls visible; edited case type/product appeared on detail; Archive returned to Cases and the archived synthetic row was absent from active search results. | `documentOverflowPx=0`, `bodyOverflowPx=0`, visible offscreen count `0` on all checked routes. |
| 430x932 | New Case, case detail, Edit CDL Case, archived CDL Cases list | Synthetic quick capture saved; Edit and Archive controls visible; edited case type/product appeared on detail; Archive returned to Cases and the archived synthetic row was absent from active search results. | `documentOverflowPx=0`, `bodyOverflowPx=0`, visible offscreen count `0` on all checked routes. |

### 2026-06-08 CDL Receive/Rework Report Proof

Metadata-only local browser proof passed against `http://localhost:5173` with the sync backend on `http://127.0.0.1:8788` using dev operator access and synthetic cases only.

| Viewport | Routes proven | Functional checks | Overflow result |
|---|---|---|---|
| 360x800 | New Case, case detail, receive/rework actions, Reports | Two synthetic at-CDL cases saved; `Receive + close` produced completed detail state; `Receive + rework` produced rework detail state; doctor report refreshed to 2 received today, 1 completed, 1 rework, 0 open at CDL, 0 late; copy/download controls visible. | `documentOverflowPx=0`, `bodyOverflowPx=0`, visible offscreen count `0` on all checked routes. |
| 390x844 | New Case, case detail, receive/rework actions, Reports | Two synthetic at-CDL cases saved; `Receive + close` produced completed detail state; `Receive + rework` produced rework detail state; doctor report refreshed to 2 received today, 1 completed, 1 rework, 0 open at CDL, 0 late; copy/download controls visible. | `documentOverflowPx=0`, `bodyOverflowPx=0`, visible offscreen count `0` on all checked routes. |
| 430x932 | New Case, case detail, receive/rework actions, Reports | Two synthetic at-CDL cases saved; `Receive + close` produced completed detail state; `Receive + rework` produced rework detail state; doctor report refreshed to 2 received today, 1 completed, 1 rework, 0 open at CDL, 0 late; copy/download controls visible. | `documentOverflowPx=0`, `bodyOverflowPx=0`, visible offscreen count `0` on all checked routes. |

### 2026-06-08 CDL Search/Filter/Status Proof

Metadata-only local browser proof passed against `http://localhost:5173` with the sync backend on `http://127.0.0.1:8788` using dev operator access and synthetic cases only.

| Viewport | Routes proven | Functional checks | Overflow result |
|---|---|---|---|
| 360x800 | New Case, case detail, Edit CDL Case, CDL Cases list | Three synthetic cases saved; one case status changed from At CDL to Completed through the edit form; provider filter showed all three rows; search isolated the target bridge row; Status filter `At CDL` showed the two active At CDL rows; Status filter `Completed` showed the edited completed row; quick `Review` showed the review row; quick `At CDL` showed the two At CDL rows. | `documentOverflowPx=0`, `bodyOverflowPx=0`, visible offscreen count `0` on all checked routes. |
| 390x844 | New Case, case detail, Edit CDL Case, CDL Cases list | Three synthetic cases saved; one case status changed from At CDL to Completed through the edit form; provider filter showed all three rows; search isolated the target bridge row; Status filter `At CDL` showed the two active At CDL rows; Status filter `Completed` showed the edited completed row; quick `Review` showed the review row; quick `At CDL` showed the two At CDL rows. | `documentOverflowPx=0`, `bodyOverflowPx=0`, visible offscreen count `0` on all checked routes. |
| 430x932 | New Case, case detail, Edit CDL Case, CDL Cases list | Three synthetic cases saved; one case status changed from At CDL to Completed through the edit form; provider filter showed all three rows; search isolated the target bridge row; Status filter `At CDL` showed the two active At CDL rows; Status filter `Completed` showed the edited completed row; quick `Review` showed the review row; quick `At CDL` showed the two At CDL rows. | `documentOverflowPx=0`, `bodyOverflowPx=0`, visible offscreen count `0` on all checked routes. |

### 2026-06-08 CDL Follow-Up Hold Sync Proof

Metadata-only local implementation proof passed against web `http://127.0.0.1:5178` and backend `http://127.0.0.1:8788` using dev operator access and synthetic seed cases only.

| Area | Functional checks | Result |
|---|---|---|
| Sync contract | iOS web-sync DTO/apply paths, backend types/validation/Postgres/import paths, and web types now carry `cdlLastStatusRequestSentAt`, `cdlFollowUpResponseSummary`, `cdlPromisedReturnDate`, `cdlFollowUpAfterDate`, and `cdlFollowUpRecordedAt` as nullable fields. | Local backend/web tests/build passed; hosted Web Sync CI, iOS Tests, and Build iOS IPA passed on implementation SHA `19d4cc5f870707345f966eb8a7c87703921ed599`. |
| Late report suppression | On report date `2026-05-29`, a synthetic overdue case with a promised return stayed in `Follow-Up Holds`, summary showed `Follow-up holds: 1`, `Late cases: 0`, and no `Late Cases` section. On `2026-06-08`, the same case reappeared with `Late cases: 1` and `ready to recheck since` text. | PASS |
| Detail and form visibility | Case detail showed `CDL Follow-Up`, prior CDL response, last request, promised return, recorded time, and ready/recheck status. Edit form showed last request, response summary, promised return, and recheck-after fields with the saved response prefilled. | PASS |
| Mobile layout | Reports, case detail, and edit form were checked at `390x844`; each reported `documentOverflowPx <= 0` and `bodyOverflowPx <= 0`. | PASS |

Validation paired with the proof: `cd web && npm test`, `cd web && npm run build`, `cd sync-backend && npm test`, `cd sync-backend && npm run build`, `npm audit --audit-level=high` in both web/backend, `git diff --check`, added-line sensitive-pattern scan, and in-app browser DOM/overflow probes all passed. Hosted runs on implementation SHA `19d4cc5f870707345f966eb8a7c87703921ed599` also passed: Web Sync CI `27158071046`, iOS Tests `27158070847`, and Build iOS IPA (unsigned) `27158070902`.

### 2026-06-08 Web CDL Late Request Body Proof

Metadata-only local browser proof passed against web `http://127.0.0.1:5182` and backend `http://127.0.0.1:8791` using dev operator access, synthetic case rows, and synthetic dashboard snapshot counts only.

| Viewport | Routes proven | Functional checks | Overflow result |
|---|---|---|---|
| 1281x926 | Reports | `CDL Late Request` preview rendered an outbound request body; eligible synthetic late case `SYN-ASK-104` appeared in the outgoing body; ETA-held synthetic case `SYN-HOLD-105` did not appear in the outgoing body; the held case stayed visible in the internal `Follow-up holds` queue; dashboard status showed `Counts aligned`. | `documentOverflowPx=0`, `bodyOverflowPx=0`, visible offscreen count `0`. |
| 390x844 | Reports | Same outbound suppression and internal hold-queue checks passed. | `documentOverflowPx=0`, `bodyOverflowPx=0`, visible offscreen count `0`; Playwright console warning check returned zero warnings/errors. |

Validation paired with the proof: `cd web && npm test -- App`, `cd web && npm test`, `cd web && npm run build`, `cd web && npm audit --audit-level=high`, `git diff --check`, and browser DOM/overflow probes all passed.

### 2026-06-09 CDL Turnaround Rule And CN Search Proof

Metadata-only local browser proof passed against web `http://127.0.0.1:5175` and backend `http://127.0.0.1:8788` using dev admin access and synthetic rows only.

| Viewport | Routes proven | Functional checks | Overflow result |
|---|---|---|---|
| 1280x720 | CDL Cases, Reports | Default Attention queue showed one attention row while a clean completed CN-style row stayed hidden; searching a punctuation-variant CN-style case number switched to search results and showed only the matching clean row. Reports showed `CDL Turnaround Rules`, case-type rows, and global rule editing from 11 to 13 workdays. | `documentOverflowPx=0`, no horizontal overflow. |
| 390x844 | Reports | `CDL Turnaround Rules` and the edited global rule remained visible at phone width. | `documentOverflowPx=0`, no horizontal overflow. |

Validation paired with the proof: `cd web && npm test` (71 tests), `cd web && npm run build`, `cd sync-backend && npm test` (216 tests), `cd sync-backend && npm run build`, `docker compose -f docker-compose.web-sync.yml config`, targeted backend CN contract tests, `git diff --check`, and in-app browser DOM/overflow probes all passed.

### 2026-06-09 Native CDL Turnaround Policy Slice

Metadata-only native iOS implementation proof passed on pushed SHA `3379328277bca093884d599f738ee177c8afb08a`.

| Area | Functional checks | Result |
|---|---|---|
| Central policy | Added `CDLTurnaroundPolicyService` with 11-workday default, persisted global setting, per-case-type overrides, completed-case average calculations, overdue/late-day helpers, and requested-return feasibility warnings. | PASS |
| Native UI | Settings can edit the global CDL rule and case-type overrides. Manual add, OCR import, and case detail warn when the requested return is earlier than the configured/observed turnaround can support. | PASS |
| Reports/counts | CDL case list, doctor views, dashboard snapshot, daily summary late request, doctor daily report, daily lab PDF, and executive risk counts now route through the shared policy instead of the old requested-date/7-workday rule. | PASS |
| Tests | Added `CDLTurnaroundPolicyServiceTests` for default 11-workday behavior, requested-return independence, case-type overrides, average-based effective rules, and requested-return warnings. | PASS |

Validation paired with the proof: local `git diff --check` passed with line-ending warnings only; `swift`, `xcodegen`, and `xcodebuild` were unavailable on this Windows host; hosted `iOS Tests` run `27214430662` passed; hosted `Build iOS IPA (unsigned)` run `27214430678` passed.

### 2026-06-09 Live CDL Turnaround Web Deploy Proof

Read-only custom-domain proof passed after manually triggering the Render static web deploy `dep-d8k2itldt1ts739gpa70` for `clinic-case-manager-web-phi-production` from main commit `c43384a7ccc4f37e053e123375da7db08acbffbc`.

| Check | Evidence | Result |
|---|---|---|
| API health | `https://api.cliniccasemanager.app/health` returned HTTP `200` with `ok: true`. | PASS |
| Web root | `https://www.cliniccasemanager.app` returned HTTP `200`. | PASS |
| Deployed bundle | Live script `/assets/index-DAHmQkVD.js` contained `CDL Turnaround Rules`, `Global overdue rule`, `Search results`, and `Search ignores queue tabs`. | PASS |

### 2026-06-08 In-House Lab Web Operations Proof

Metadata-only local browser proof passed against web `http://127.0.0.1:5181` and backend `http://127.0.0.1:8789` using dev operator access and synthetic dashboard snapshot counts only.

| Viewport | Routes proven | Functional checks | Overflow result |
|---|---|---|---|
| 360x800 | Dashboard, In-House Lab | Dashboard `In-House Lab` metric opened the read-only lab operations view; open lab count `4`, overdue lab count `2`, `Lab Workboard`, and `Row-level lab sync pending` were visible; no synthetic patient identifiers appeared. | `documentOverflowPx=0`, `bodyOverflowPx=-15`, visible offscreen count `0`. |
| 390x844 | Dashboard, In-House Lab | Same snapshot-backed lab view checks passed. | `documentOverflowPx=0`, `bodyOverflowPx=-15`, visible offscreen count `0`. |
| 430x932 | Dashboard, In-House Lab | Same snapshot-backed lab view checks passed. | `documentOverflowPx=0`, `bodyOverflowPx=-15`, visible offscreen count `0`; Playwright console warning check returned zero warnings/errors. |
| 1280x900 | Dashboard, In-House Lab | Same snapshot-backed lab view checks passed. | `documentOverflowPx=0`, `bodyOverflowPx=-15`, visible offscreen count `0`. |

Validation paired with the proof: `cd web && npm test`, `cd web && npm run build`, `cd sync-backend && npm test -- inHouseLabWorkflowDocs`, `git diff --check`, added-line sensitive-pattern scan, and browser DOM/overflow probes all passed.

### 2026-06-09 Web CDL Turnaround Policy Unit Coverage

Metadata-only local verification. Added `web/src/test/cdlTurnaroundPolicy.test.ts` to pin the previously untested configurable-overdue and requested-return feasibility engine that drives "warn doctors when a requested return date is unrealistic."

| Area | Functional checks | Result |
|---|---|---|
| Configured workdays | Global 11-workday default and per-case-type override resolution (key normalized across casing/punctuation). | PASS |
| Observed turnaround | Business-day count from sent to received, `completedAt` fallback, null for missing/inverted dates. | PASS |
| Average by case type | Averages only matching, non-deleted, returned rows; null average when no completed samples. | PASS |
| Effective threshold | `max(configured, ceil(observed average))`; fractional average rounds up; configured rule kept when average is shorter. | PASS |
| Feasibility warning | `requestedReturnFeasibility` flags requests earlier than the effective earliest-feasible date, including the exact boundary day, and widens the window when the observed average runs longer than the configured rule. | PASS |
| Sanitization/persistence | Workday clamping to 1..60 with rounding, settings normalization/label dropping, storage round-trip, corrupt-JSON and null-storage fallbacks. | PASS |
| Stats table | Per-case-type configured/effective/override summary sorted by label; single `Unspecified` row when empty. | PASS |

Validation paired with the proof: `cd web && npm test` (7 files, 98 tests), `cd web && npm run build` (`tsc -b` + `vite build`), `git diff --check`, and an added-line sensitive-pattern scan all passed. Test data is synthetic only (`SYNTHETIC, S0000`); no PHI, tokens, or credentialed URLs. Change is test-only and touches no runtime code.

### 2026-06-09 Doctor Case List Single-Pass Overdue Fix

Metadata-only proof for pushed SHA `57e345ef8cb33486f4fa9501abcb33cf417e22bf`. `DoctorCasesView` (per-doctor case list) still ran the old per-row `comparisonRows` overdue path: every row badge, overdue filter pass, and the overdue summary count rebuilt case-type turnaround stats by scanning all rows, and the filtered list was computed twice per render. The view now builds one turnaround evaluation context per render, caches overdue case IDs in a set, and binds the filtered list once — the same pattern `82fd81d` applied to Cases/Dashboard/Daily Summary/Doctors top-level. Behavior parity between the per-call and context paths is pinned by the existing `testEvaluationContextMatchesPerCallOverduePolicy` native test.

Validation: hosted `iOS Tests` run `27230959540` passed and hosted `Build iOS IPA (unsigned)` run `27230959483` passed on the implementation SHA (local Swift builds are unavailable on this Windows host); `git diff --check` and changed-line sensitive-pattern scan passed. Web/phone-browser parity is unaffected (native-only render-path change; no behavior or contract change).

### 2026-06-09 Report Generation Single-Pass Overdue Fixes

Metadata-only proof for pushed SHAs `c8b12aa` (daily report/late-request paths) and `a7b2c93` (executive PDF), with `ab2a7e0` (daily lab PDF + parity test) following on the same pattern. These complete the single-pass turnaround campaign: every unbounded per-row overdue/late computation now builds one `CDLTurnaroundPolicyService` evaluation context per render or report instead of rescanning all rows per item.

| Area | Change | Result |
|---|---|---|
| Policy service | Added a `lateBusinessDays` evaluation-context overload beside the existing `isOverdueAtCDL`/`effectiveWorkdays` overloads; added `testLateBusinessDaysMatchesEvaluationContextPath` pinning it to the per-call path. | PASS |
| Doctor daily reports | `buildSnapshot` builds one context per snapshot and threads it through every report case item (was: full-case-list stats rescan per item per doctor). | PASS |
| Daily Summary late request | Late-request filter, follow-up-hold filter, sort comparator, and mail-item map share one precomputed late-days-by-ID map per computation; the bounded on-screen list (<=6 rows) keeps the existing path. | PASS |
| Executive PDF | `Snapshot` carries one turnaround context used by snapshot counts, provider stats, and risk-case filter/sort/map; the public `comparisonRows` variant is kept for `OperationalReportingService`. | PASS |
| Daily lab PDF | Still-out table builds one context for its per-row OVERDUE labels. | PASS |

Validation: hosted `iOS Tests` run `27231357875` and `Build iOS IPA (unsigned)` run `27231358220` passed on `a7b2c93` (local Swift builds unavailable on this Windows host); `git diff --check` and added-line sensitive-pattern scans passed per commit. Behavior is unchanged — context-vs-per-call parity is test-pinned. Remaining `comparisonRows` call sites are intentionally bounded: case detail (single row) and form requested-return warnings (single case). Web/phone-browser parity unaffected (native-only).

### 2026-06-09 Web Business-Day Calendar Unit Coverage

Metadata-only local verification. Added `web/src/test/businessDays.test.ts` to pin the weekend/observed-federal-holiday calendar and business-day arithmetic that every web overdue, turnaround, and follow-up-hold calculation depends on. With this and the turnaround-policy file, all four `web/src/domain` modules now have dedicated unit tests.

| Area | Functional checks | Result |
|---|---|---|
| Date parsing | Plain `YYYY-MM-DD` parsed as local midnight; ISO date-time accepted; junk/empty/null/undefined rejected. | PASS |
| Day helpers | `startOfLocalDay` strips time; `addDays` crosses month boundaries forward/backward. | PASS |
| Next business day | Weekday kept; weekends rolled forward; Juneteenth (Fri 2026-06-19) and the weekend rolled to Mon 2026-06-22; observed Independence Day (Fri 2026-07-03) treated as non-business. | PASS |
| addBusinessDays | Zero/negative counts roll the start to a business day; weekends skipped; observed holiday skipped mid-count. | PASS |
| elapsedBusinessDays | Same-day and reversed ranges return 0; weekday counting excludes weekends; observed Independence Day and Thanksgiving (Thu 2026-11-26) subtracted from the elapsed count. | PASS |

Validation paired with the proof: `cd web && npm test` (8 files, 112 tests), `cd web && npm run build` (`tsc -b` + `vite build`), `git diff --check`, and an added-line sensitive-pattern scan all passed. Test-only; no runtime code changed; no PHI/synthetic identifiers needed (pure date math).

### 2026-06-09 Backend Reporting Business-Day Engine

Metadata-only local verification. Added `sync-backend/src/reporting/businessDays.ts` and `sync-backend/tests/reportingBusinessDays.test.ts` (14 tests) as the first route-free slice of the Goal 8 backend executive-report engine. The engine works on clinic-local `YYYY-MM-DD` day keys derived from instants via an explicit IANA timezone (default `America/Chicago`, matching iOS `DoctorDailyReportService.defaultTimeZone`), so business-day math is independent of the UTC server clock.

| Area | Functional checks | Result |
|---|---|---|
| Day keys | Parse/format round-trip; malformed and impossible dates (`2026-02-30`) rejected; month/year rollover without timezone drift. | PASS |
| Timezone conversion | Late-evening UTC instants map to the previous clinic-local day in CDT and CST; explicit `UTC` override honored; plain date strings pass through; junk/null rejected. | PASS |
| Calendar rules | Weekends, Juneteenth 2026-06-19, observed Independence Day 2026-07-03, Thanksgiving 2026-11-26, and next-year observed New Year are non-business days. | PASS |
| Arithmetic | `addBusinessDays` skips weekends/holidays and clamps zero/negative counts; `elapsedBusinessDays` excludes weekends/holidays and returns 0 for same-day/reversed ranges; invalid keys throw instead of guessing. | PASS |
| Cross-engine anchor | The 11-workday overdue boundary (sent Mon 2026-06-01 -> overdue Wed 2026-06-17, not Tue 2026-06-16) matches the web `cdlCaseMetrics` tests. | PASS |

Validation: `cd sync-backend && npm test` (25 files, 233 tests) and `cd sync-backend && npm run build` passed; `git diff --check` and added-line sensitive-pattern scan passed. Pure computation only — no routes, schema, flags, or behavior changes; nothing imports the module yet.

### 2026-06-09 Backend CDL Turnaround Layer

Metadata-only local verification. Added `sync-backend/src/reporting/cdlTurnaround.ts` and `sync-backend/tests/reportingCdlTurnaround.test.ts` (13 tests) as Goal 8 engine ladder step 2, mirroring the web `cdlTurnaroundPolicy`/`cdlCaseMetrics` rules and the iOS evaluation-context pattern over `CDLCaseSyncEnvelope` rows.

| Area | Functional checks | Result |
|---|---|---|
| Settings | 11-workday default, 1..60 clamping/rounding, override-key normalization, junk fallback. | PASS |
| Observed turnaround | Clinic-local business-day count sent-to-returned with `completedAt` fallback; null for missing/inverted dates. | PASS |
| Overdue rule | 11-workday boundary (sent Mon 2026-06-01 -> overdue 2026-06-17, not 2026-06-16); intake/rework/received/deleted/unsent rows excluded; case-type override boundary. | PASS |
| Effective threshold | Single-pass context lengthens configured rule to ceil(completed average); fractional average rounds up; deleted/unreturned/other-type rows excluded from averages; unseen case types fall back to configured. | PASS |
| Late days | Null at the effective threshold day, 1 workday late the next business day — matching the native `lateBusinessDays` parity test. | PASS |
| Clinic timezone | A `2026-06-02T01:00Z` sent instant counts as June 1 in `America/Chicago` but June 2 under an explicit `UTC` context, shifting the overdue boundary accordingly. | PASS |

Validation: `cd sync-backend && npm test` (26 files, 246 tests) and `cd sync-backend && npm run build` passed; `git diff --check` and added-line sensitive-pattern scan passed. Pure computation; no routes, schema, or flags; nothing imports the module yet. Slice 7a hosted proof: Web Sync CI run `27232027693` passed on `12a57a7`.

### 2026-06-10 Backend Executive Report Metrics Builder

Metadata-only local verification. Added `sync-backend/src/reporting/executiveReport.ts` and `sync-backend/tests/reportingExecutiveReport.test.ts` (9 tests) completing the Goal 8 engine ladder's computation layer: a route-free port of the web `executiveReportMetrics` builder (plus the `hasCdlQualityIssues` quality rules) over backend `CDLCaseSyncEnvelope` rows and the optional iPhone dashboard snapshot, on clinic-local day keys.

| Area | Functional checks | Result |
|---|---|---|
| Period ranges | Monday-start weeks (Sunday rolls back six days), calendar month/quarter/year starts, deterministic date labels. | PASS |
| Quality rules | Web-anchor parity for required fields, LAST,/UNKNOWN identifiers, DR-only provider, missing CN, missing product+type, missing requested return, outgoing-unsent (with queued-walkover exception), incoming-unreceived, and day-key date-ordering checks. | PASS |
| Web anchor scenario | Month ending 2026-05-25 with two synthetic rows reproduces the web engine: Created 2, Completed 1, Completion 50%, On-Time 100%, Avg 1.0 workdays, Digital 50%, snapshot-only lab cards (4 open / 1 overdue), quality-review action, provider workload text. | PASS |
| Overdue counting | At-CDL row sent 2026-05-01 counts 15 clinic-local workdays by 2026-05-25 (Memorial Day excluded) and lands in Overdue Work, provider workload, and actions. | PASS |
| Snapshot-missing path | `--` lab values, `No iPhone snapshot` note, and no snapshot caveat action without an uploaded snapshot. | PASS |
| Deleted/timezone handling | Deleted rows excluded everywhere; out-of-period created rows still count in open backlog; a `2026-06-01T01:00Z` case date is May in `America/Chicago` but June under explicit `UTC`. | PASS |

Validation: `cd sync-backend && npm test` (27 files, 255 tests) and `cd sync-backend && npm run build` passed; `git diff --check` and added-line sensitive-pattern scan passed. Pure computation; no routes, schema, or flags; nothing imports the module yet. Prior-slice hosted proofs: slice 6 (`ab2a7e0`/`0f4129d`) iOS Tests `27231861796` and Build iOS IPA `27231861783` passed; slice 7b (`a15b8d7`) Web Sync CI `27232206351` and Build iOS IPA `27232271189` passed.

### 2026-06-10 Gated Executive Report API

Metadata-only local verification. Added a read-only, admin-only `GET /v1/reports/executive` endpoint that exposes the backend report engine, disabled by default behind `EXECUTIVE_REPORT_API_ENABLED` (404 for every role until the flag is set), following the lab dry-run route precedent.

| Area | Functional checks | Result |
|---|---|---|
| Default-off | Route returns 404 `not_found` for viewer, admin, and unauthenticated requests while the flag is unset; `loadConfig({})` resolves the flag false. | PASS |
| Role gate | Viewer and operator receive 403 when the flag is enabled; only admin reaches the report. | PASS |
| Report payload | Month/asOf query returns the engine report (period label, metric values, snapshot-missing lab labels, provider workload, text body); the response body carries no patient identifiers. | PASS |
| Query validation | Unknown period values, non-`YYYY-MM-DD` asOf, and unexpected query keys return 400 `invalid_query`; period defaults to `week` and asOf to the clinic-local today. | PASS |
| Production gates | `web-sync-production-preflight.mjs` and `web-sync-phi-production-gate.mjs` now fail unless `EXECUTIVE_REPORT_API_ENABLED` is explicitly false; gate tests cover enabled and missing cases; `.env.example` documents the flag. | PASS |
| Parity map | `docs/executive-reporting-parity-map.md` and its docs test now record the backend engine and gated endpoint, with report-run/metric history still missing. | PASS |

Validation: `cd sync-backend && npm test` (28 files, 263 tests) and `cd sync-backend && npm run build` passed; `git diff --check` and added-line sensitive-pattern scan passed; hosted Web Sync CI run `27276092417` passed on `82741e7` (slice 7c run `27275642358` passed on `41db5a8`). Enabling the flag anywhere in production remains an owner decision.

### 2026-06-10 Live Web Deploy From Current Main

Owner-approved Render static web deploy `dep-d8klm9navr4c739l24l0` for `clinic-case-manager-web-phi-production` built from main commit `96180d2` and went live. Correction to earlier records: the previously live deploy was `dep-d8k3fr3eo5us73elbmc0` from `e905212` (not `c43384a`), which already contained the web Executive Report; this deploy aligns the live bundle with the current main tip.

| Check | Evidence | Result |
|---|---|---|
| Web root | `https://www.cliniccasemanager.app` returned HTTP `200`. | PASS |
| Deployed bundle | Live script `assets/index-BJF5mQp7.js` contains `Executive Report`, `CDL Turnaround Rules`, `Follow-up holds`, and `CDL Late Request`. | PASS |
| API health | `https://api.cliniccasemanager.app/health` returned HTTP `200`. | PASS |
| PWA manifest | `/manifest.webmanifest` returned HTTP `200`. | PASS |
| Backend gating | Production backend remains on its 2026-06-04 deploy (no auto-deploy); `GET /v1/reports/executive` on the production API returns HTTP `404`, so the new report API is not exposed in production. | PASS |

This closes the Goal 8 "record hosted CI/deploy/live-asset proof for the web Executive Report MVP" item. Backend production deploys and `EXECUTIVE_REPORT_API_ENABLED` remain owner-gated.

## iOS Capability Parity Ladder (Owner Top Goal, 2026-06-10)

Owner directive: the web app on a phone browser must eventually do everything the iPhone app can do, so it can take over if the iPhone app is unavailable or the owner moves to Android. This ladder is the authoritative gap list; the loop works it top-down by value and safety. Two kinds of gaps exist: UI/workflow gaps (web screen missing) and data-continuity gaps (records that only exist on the iPhone and do not sync — these block any web fallback regardless of UI).

| # | iOS capability | Type | Web status | Next safe slice |
|---:|---|---|---|---|
| 1 | Doctor report / late-request email dispatch (Mail draft, user-confirmed) | UI | DONE 2026-06-10: web Reports page has `Email report` and `Email CDL request` mailto draft links with iOS-matching subjects, RFC 6068 CRLF body encoding, no auto-send, and unit+integration tests proving held cases stay out of the outbound draft. Recipient prefill needs doctor-contact sync (see item 12 note). | Deploy with the next owner-approved web deploy; record phone-width proof. |
| 2 | Sync conflict review screen | UI | PARTIAL 2026-06-10: read-only web `Sync Review` page lists backend-recorded iPhone sync-conflict audit events (reason/operation/fields, newest first, open-case links) via new viewer-gated `GET /v1/audit/cdl-cases`. Contract step done: `docs/web-sync/pending-review-sync-contract.md` defines the metadata-minimized pending-queue projection, `PENDING_REVIEW_SYNC_ENABLED=false` gating, advisory resolution requests (iPhone stays authoritative), and a six-step sequencing plan. | DONE step 2 (2026-06-10): `sync-backend/src/validation/pendingReview.ts` + contract tests (strict schemas; excluded payload/value fields rejected; reason-code enum from the iOS resolution service; empty batch clears a device projection). Step 3 DONE (2026-06-10): `010_pending_reviews.sql` — composite device_id+stable_id PK for idempotent device projection replacement, plus the resolution-requests table. Step 4 routes DONE (2026-06-10): gated pending-review push/list routes, 404 behind default-false PENDING_REVIEW_SYNC_ENABLED with preflight/PHI-gate enforcement; resolution-request routes remain 404 stubs. FULL PIPELINE DONE (2026-06-10): contract, validation, schema, gated routes, Postgres mapper, web live list, and gated iOS push (iOS CI proven) - dark behind PENDING_REVIEW_SYNC_ENABLED + the iOS toggle; web resolution commands remain a later gated slice. |
| 3 | In-house lab work logs (LabView row-level) | Data + UI | Snapshot counts only; contracts/validation/schema/planner/dry-run exist; sync/commit routes 404 behind default-false flags | Continue the documented `in-house-lab-runtime-plan.md` sequence behind existing flags: gated lab row pull route + read-only web lab board from synced rows; writes stay flag-gated until owner window. |
| 4 | Patients (PatientsView/PatientDetail) | Data + UI | CONTRACT DRAFTED 2026-06-10 in `docs/web-sync/device-owned-records-sync-contracts.md`: projection ceiling is the display key (`LASTNAME INITIAL LAST4`, matching CDL rows); full name/DOB/phone/email/insurance explicitly excluded; gated flag + labWorkLog-style envelope + sequencing defined. | FULL PIPELINE + WEB VIEW DONE 2026-06-10 (iPhone Records page; dark behind PATIENT_SYNC_ENABLED + iOS toggle until owner enablement). |
| 5 | Tasks (TasksView) | Data + UI | CONTRACT + VALIDATION DONE 2026-06-10: taskItem schema rejects free-text title/notes by strict parsing with proving fixtures. | FULL PIPELINE + WEB VIEW DONE 2026-06-10 (iPhone Records page; dark behind the type flag + iOS toggle until owner enablement). |
| 6 | Equipment/assets (OperationalAssetsView) | Data + UI | CONTRACT + VALIDATION DONE 2026-06-10: operationalAsset schema rejects all six excluded free-text fields with proving fixtures; https-only systemURL. | FULL PIPELINE + WEB VIEW DONE 2026-06-10 (iPhone Records page; dark behind the type flag + iOS toggle until owner enablement). |
| 7 | Barcode scan receive | UI | DONE 2026-06-10: web `Scan case` on the CDL Cases toolbar — feature-detected `BarcodeDetector` camera scanning (environment camera, 300ms detect loop, track cleanup on close/unmount, denied-access fallback) with an always-present manual case-number entry form; normalization matches the case-list search; 24 new tests. iOS Safari lacks `BarcodeDetector`, so manual entry is the guaranteed path there (camera path works on Android Chrome). | Record phone-width proof with the next deploy. |
| 8 | Photo/OCR case import | UI | PARTIAL 2026-06-10: local-only case slip photo aid on quick capture (camera/file preview as typing reference; never uploaded/stored; URL lifecycle tested). Upload/OCR parity intentionally deferred: v1 sync rejects attachment payloads, so server-side photos need an owner-approved attachment contract first. | Owner decision on an attachment contract; otherwise item complete as a capture aid. |
| 9 | Walkover batch sheet | UI | DONE 2026-06-10: web walkover batch panel mirrors the iOS batch semantics exactly (verified against CDLWalkoverBatchService.applyBatch); operator-only; conflict-aware sequential updates; count-only summaries. | Record phone-width proof with the next deploy. |
| 10 | Backup export (`.ccmbackup`) | Data | Web imports but cannot export | Admin-gated metadata-only export endpoint + download after lab/patient/task data lands; until then iPhone backups remain the export path. |
| 11 | Offline data entry | Platform | PARTIAL 2026-06-10: quick-capture creates queue offline in an account-scoped IndexedDB outbox and auto-replay on reconnect (conflict-aware, count-only summaries, sidebar badge); service worker untouched. Offline edits/receives and offline data VIEWING remain open. | Offline read cache and edit queue as later slices. |
| 12 | Settings parity (DONE core 2026-06-10: web Settings page live with sync-surface status; remaining items per parity map are ios-only or owner-gated) (delivery settings, backups, sync controls) | UI | INVENTORY DONE 2026-06-10: `docs/web-settings-parity-map.md` classifies all 16 iOS Settings sections (web-relevant / ios-only / already-on-web) with next slices. DoctorContact sync (same contracts doc) is flagged first because it fills the empty To: field on the web Email buttons. | DONE validation step (2026-06-10): `sync-backend/src/validation/doctorContact.ts` + contract tests (projected fields only; name/phone rejected by strict parsing; email/timezone validation). Migration DONE (2026-06-10): `009_doctor_contacts.sql` schema-only with bounded checks and excluded-column test guard. Routes DONE (2026-06-10): gated doctor-contact push/list, 404 behind default-false DOCTOR_CONTACT_SYNC_ENABLED with preflight/PHI-gate enforcement. FULL PIPELINE DONE (2026-06-10): contract, validation, schema, gated routes, Postgres mapper, web To:/CC prefill, and gated iOS push (iOS CI proven) - dark behind DOCTOR_CONTACT_SYNC_ENABLED + the iOS deviceRecordPush toggle until owner enablement. |

Continuity caveat recorded for the owner: until ladder items 3-6 land, a lost iPhone strands patients, tasks, equipment, row-level lab history, and photos (recoverable only from `.ccmbackup` backups). CDL cases and dashboard counts are already safe on the backend.

## Known Gaps

- PWA app-shell install/offline capability is locally and custom-domain proven, but physical install prompt proof and full offline operations are not claimed; `/v1/` and `/auth/` remain network-only by design.
- Executive reporting now has a parity map and read-only web MVP, but backend report/export/history APIs, web PDF/email delivery, row-level lab executive history, and physical phone-browser executive report proof are not recorded.
- Phone-browser proof is still incomplete for executive reporting and true physical-device browser coverage; In-House Lab has local phone-width browser proof but not owner-approved physical-phone proof.
- CDL late-case follow-up now has local and hosted CI web/backend/iOS sync-contract proof plus local web outbound-request proof. Web configurable turnaround rules are locally and live-asset proven, and the web turnaround policy engine (global default, case-type overrides, observed-average effective thresholds, requested-return feasibility warnings) now has dedicated unit coverage. Native iOS turnaround policy/settings/warnings have hosted iOS CI proof; true physical phone-browser proof is not claimed yet.
- In-house lab tracking now has a first-class state/reporting contract, a row-level web/backend projection contract, a runtime route/storage/audit plan, backend validation/types, disabled sync/commit/session routes, production/PHI flag gates, schema-only lab storage, an isolated Postgres mapper/store seam, an isolated count-only dry-run planner, a gated admin dry-run route, and a read-only web operations view, but row-level lab sync writers, commit import, and web editing are not implemented.
- Production PHI readiness remains blocked until owner/business GO and final safety evidence are recorded.

## Next Slice

Done (2026-06-19): CaseProof account-scope endpoint owner-review planning landed in `docs/caseproof-account-scope-endpoint-plan.md`, `docs/caseproof-account-scope-endpoint-owner-review.md`, and `sync-backend/tests/caseproofAccountScopeEndpointPlanDocs.test.ts`. A later exact approval implemented the disabled-by-default read-only backend `GET /v1/caseproof/account-scopes` endpoint, returning only `accountId`, `accountKind`, `userId`, and `membershipRole`; later Slice 26 added only the separately approved Settings display. Static and route tests prove no account switching UI, writes, production flag enablement, or PHI behavior exists.

Done (2026-06-19): CaseProof account-scope endpoint boundary hardening landed in `sync-backend/tests/caseproofAccountScopesEndpointStaticBoundary.test.ts` and strengthened `sync-backend/tests/caseproofAccountScopeRoutes.test.ts`. It proves the endpoint ignores query/body account IDs and user IDs, has no mutating methods or account-ID path segments, uses only the actor-based membership listing, returns exactly the four minimized fields even from polluted membership fixtures, is connected only to the approved read-only Settings display, and remains blocked by production preflight and PHI gates.

Done (2026-06-19): CaseProof web account-scope display owner-review planning landed in `docs/caseproof-web-account-scope-display-plan.md`, `docs/caseproof-web-account-scope-display-owner-review.md`, and `sync-backend/tests/caseproofWebAccountScopeDisplayPlanDocs.test.ts`. Slice 26 later implemented the approved read-only Settings display for only `accountId`, `accountKind`, `userId`, and `membershipRole`; the boundary guard now proves the client method is parameter-free, the display is not account switching, no web route is added, and no local/session account-scope persistence exists.

Done (2026-06-19): Slice 26 implemented the read-only web CaseProof account-scope display in `web/src/api/client.ts`, `web/src/App.tsx`, `web/src/pages/SettingsPage.tsx`, and `web/src/types.ts`. The display renders only in Settings, hides when the endpoint is 404/403, handles an empty scope array, shows VA/doctor-office/dental-lab scopes as separate rows, and does not render display names, case/lab/patient/packet/attachment/OCR/AI/raw-row/PHI data or account selection controls.

Done (2026-06-19): Slice 27 hardened the read-only web CaseProof account-scope display with stronger App/client tests and `sync-backend/tests/caseproofWebAccountScopeDisplayBoundary.test.ts`. It proves the table remains limited to Account ID, Kind, User ID, and Role; 403/404 states do not render account data; non-disabled errors are not hidden; no account-selection controls, active-account state, local/session storage, URL/query account selection, backend route changes, writes, PHI, case, lab directory, packet, OCR, AI, or production flag enablement were added.

Done (2026-06-19): Slice 28 added the pure account-scope selection contract in `sync-backend/src/platform/accountScopeSelection.ts`, tests in `sync-backend/tests/platformAccountScopeSelection.test.ts`, and documentation in `docs/caseproof-account-scope-selection-contract.md`. It selects only by requested `accountId`, never by display name, never defaults to the first account, fails closed on unknown/duplicate/invalid scopes, preserves VA/doctor-office/dental-lab/demo/platform-admin separation, returns frozen four-field scope copies, and remains unwired from web, routes, auth, writes, storage, production flags, case/lab/packet authorization, and PHI behavior.

Done (2026-06-19): Slice 29 added a Settings-only read-only account-scope selection preview in `web/src/pages/SettingsPage.tsx` with helper coverage in `web/src/domain/caseProofAccountScopeSelection.ts`. Users can choose one visible scope for preview only; the copy says it does not switch accounts or change case access, the selected preview shows only `accountId`, `accountKind`, `userId`, and `membershipRole`, no default scope is auto-selected, duplicate/invalid/unknown scopes fail closed, and tests prove selection does not call the backend, refresh cases, write storage, change URL state, persist across navigation, or expose display/case/lab/packet/PHI fields.

Done (2026-06-19): Slice 30 hardened the Settings-only account-scope preview boundary without adding runtime behavior. `web/src/test/App.test.tsx` now snapshots relevant API call counts after Settings loads and proves preview clicks do not call account-scope, case, patient, task, doctor-contact, pending-review, operational-asset, audit, export, or AI APIs; do not write/remove browser storage; and do not change URL or history state. Static/docs guards now require the selected-preview status gate, frozen exact-key helper behavior, and proof-only Slice 30 documentation.

Done (2026-06-19): Slice 31 added planning docs for future real account switching / active account selection in `docs/caseproof-active-account-selection-plan.md` and `docs/caseproof-active-account-selection-owner-review.md`, guarded by `sync-backend/tests/caseproofActiveAccountSelectionPlanDocs.test.ts`. The docs distinguish Settings-only preview selection from real active-account selection, mark real switching as authorization-sensitive, define the future exact four-field active account shape, require accountId-only selection using the existing contract, recommend in-memory-only first implementation, list required future tests, and statically prove no runtime active-account implementation exists yet.

Done (2026-06-19): Slice 32 added the pure, unwired web active-account state helper in `web/src/domain/caseProofActiveAccountState.ts`, with coverage in `web/src/test/caseProofActiveAccountState.test.ts`, `sync-backend/tests/caseproofWebActiveAccountStateBoundary.test.ts`, and updated planning-doc guards. The helper is in-memory only, selects by `accountId` through the existing helper, never defaults, fails closed on duplicate/invalid/unknown scopes, returns frozen four-field scope copies, supports safe clear states, and remains unwired from App, Settings, routes, API calls, backend behavior, storage, URL state, authorization, case filtering, writes, production flags, and PHI behavior.

Done (2026-06-19): Slice 33 added docs/static guards for future account-scoped authorization in `docs/caseproof-account-scoped-authorization-plan.md`, `docs/caseproof-account-scoped-authorization-owner-review.md`, and `sync-backend/tests/caseproofAccountScopedAuthorizationPlanDocs.test.ts`. The plan documents backend-verified actor identity, active membership requirements, spoofed-header rejection, account-kind and synthetic/demo matching, role matrix boundaries, platform-admin non-bypass behavior, account-scoped case prerequisites, metadata-only logging, and future owner approval language. No auth integration changes, runtime authorization enforcement, routes, UI, account switching, case filtering, writes, config, flags, production enablement, or PHI behavior was added.

Done (2026-06-19): Slice 34 added docs/static guards for future schema-only migrations in `docs/caseproof-future-schema-migration-plan.md`, `docs/caseproof-future-schema-migration-owner-review.md`, and `sync-backend/tests/caseproofFutureSchemaMigrationPlanDocs.test.ts`. The plan pins the current SQL boundary to `018_caseproof_accounts.sql`, `caseproof_accounts`, and `caseproof_account_memberships`; documents future lab directory, case packet, requirement/draft, routing, attachment, AI, and public-link schema gates; requires exact migration/table owner approval, rollback and restore-drill proof, excluded-column tests, and no later-phase table leakage. No additional SQL migration, restore-drill code, storage seam, route, UI, auth behavior, config, flag, write, seed, production migration run, production enablement, or PHI behavior was added.

Done (2026-06-19): Slice 35 added docs/static guards for future production migration execution in `docs/caseproof-production-migration-execution-plan.md`, `docs/caseproof-production-migration-execution-owner-review.md`, and `sync-backend/tests/caseproofProductionMigrationExecutionPlanDocs.test.ts`. The plan requires exact environment/database, migration filenames, owner-approved start/end window, backup or snapshot proof, restore evidence, preflight and PHI gate PASS results, rollback/support owners, metadata-only count proof, abort criteria, and proof that `RUN_MIGRATIONS_ON_START=false` plus migration approval variables are cleared afterward. No production migration run, SQL migration, restore-drill code, config/env change, route, UI, auth behavior, runtime read/write, seed, production flag enablement, or PHI behavior was added.

Done (2026-06-19): Slice 36 added a no-SQL lab directory migration readiness package in `docs/caseproof-lab-directory-migration-readiness.md`, `docs/caseproof-lab-directory-migration-owner-review.md`, and `sync-backend/tests/caseproofLabDirectoryMigrationReadinessDocs.test.ts`. The package documents future migration `019_caseproof_lab_directory.sql`, future table `caseproof_lab_directory_entries`, future columns and constraints, future migration tests, and the exact future approval phrase required before SQL. No SQL migration, schema change, restore-drill code, runtime route, store method, service wiring, UI, auth/config change, write, seed, production flag enablement, lab exchange, uploads/storage, AI/model call, or PHI behavior was added.

Done (2026-06-19): Slice 37 added pure future lab-directory persistence row contracts and mapper tests in `sync-backend/src/platform/labDirectoryPersistenceContract.ts`, `sync-backend/tests/platformLabDirectoryPersistenceContract.test.ts`, and `docs/caseproof-lab-directory-persistence-contract.md`. The mapper converts the planned `caseproof_lab_directory_entries` row shape into the existing pure `LabDirectoryEntry` contract, proves display names are not identity, soft-deleted rows are not active, and only active verified linked CaseProof lab rows become seamless candidates. No SQL migration, schema change, Postgres store implementation, runtime route, service wiring, UI, auth/config change, runtime read/write, seed, production flag enablement, lab exchange, uploads/storage, AI/model call, or PHI behavior was added.

Done (2026-06-19): Slice 38 added a test-only memory lab-directory store proof in `sync-backend/tests/helpers/memoryCaseProofLabDirectoryStore.ts`, `sync-backend/tests/platformLabDirectoryMemory.test.ts`, and `docs/caseproof-lab-directory-memory-proof.md`. The helper accepts only synthetic fixtures, uses the Slice 37 mappers, returns defensive copies, fails closed for duplicate IDs and invalid rows, excludes deleted rows from active/selectable lookup, preserves created-by account boundaries, and proves display-name collisions do not merge identity. No production export, SQL migration, schema change, Postgres store implementation, runtime route, service wiring, UI, auth/config change, runtime read/write, seed, production flag enablement, lab exchange, uploads/storage, AI/model call, or PHI behavior was added.

Done (2026-06-19): Slice 39 added docs/static guardrails for a future read-only Postgres lab-directory store in `docs/caseproof-postgres-lab-directory-store-plan.md`, `docs/caseproof-postgres-lab-directory-store-owner-review.md`, and `sync-backend/tests/caseproofPostgresLabDirectoryStorePlanDocs.test.ts`. The plan documents future read-only method names, `created_by_account_id` query boundaries, no global entry-ID lookup, display-name non-identity, pure mapper reuse, explicit column-list/no-wildcard-select requirements, implementation-test expectations, and the future owner approval phrase. No Postgres store implementation, SQL migration, schema change, runtime route, service wiring, UI, auth/config change, runtime read/write, seed, production flag enablement, lab exchange, uploads/storage, AI/model call, or PHI behavior was added.

Done (2026-06-19): Slice 40 added docs/static guardrails for future read-only internal lab-directory API routes in `docs/caseproof-lab-directory-api-plan.md`, `docs/caseproof-lab-directory-api-owner-review.md`, and `sync-backend/tests/caseproofLabDirectoryApiPlanDocs.test.ts`. The plan documents future route candidates `GET /v1/caseproof/lab-directory` and `GET /v1/caseproof/lab-directory/:entryId`, minimized DTO fields, active-account boundary behavior, planning-only `CASEPROOF_LAB_DIRECTORY_ENABLED=false`, future route tests, and the exact owner approval phrase. No route implementation, web API client method, config flag, Postgres store implementation, SQL migration, schema change, runtime read/write, UI, production flag enablement, lab exchange, uploads/storage, AI/model call, or PHI behavior was added.

Done (2026-06-19): CaseProof Postgres account store boundary hardening landed in `sync-backend/tests/caseproofPostgresAccountStoreBoundary.test.ts`. The test is static and side-effect-free; it originally proved the Slice 20 adapter stayed unwired, and later Slice 23 updated it to allow only app-startup wiring for the disabled account-scope endpoint, with no broad account routes, no writes, no `SELECT *`, closed production gates, and only the two Phase 1 account tables referenced.

Done (2026-06-18, updated 2026-06-19): Static CaseProof runtime-gate policy checks landed in `sync-backend/tests/caseproofRuntimeGateDocs.test.ts`. The test verifies planning docs exist, only `CASEPROOF_ACCOUNTS_ENABLED` is implemented as a required-false config/preflight/PHI-gate flag, all later flags remain placeholders only, current runtime/web boundaries allow only the approved backend account-scope route plus read-only web client/App handoff, no web route is added, and key risk-register categories remain present.

Done (2026-06-18): CaseProof runtime gate planning landed in `docs/caseproof-runtime-gate-plan.md`, `docs/caseproof-account-persistence-plan.md`, `docs/caseproof-schema-migration-plan.md`, `docs/caseproof-production-gates-plan.md`, and `docs/caseproof-runtime-risk-register.md`. This is docs-only planning; every runtime gate remains not started.

Done (2026-06-18): CaseProof pure contract ladder completed through `sync-backend/src/platform/caseProofRoutingDecision.ts`, then indexed with `sync-backend/src/platform/index.ts` and inventoried in `docs/caseproof-platform-contract-index.md`. Most CaseProof platform modules remain unwired runtime contracts; the approved account-scope endpoint now consumes only the account-scope/account-store pieces behind the disabled backend route. Later runtime gates still require separate approval.

Done (2026-06-09): added direct web unit coverage for the CDL turnaround policy engine (`web/src/test/cdlTurnaroundPolicy.test.ts`), pinning the configurable 11-workday global rule, per-case-type overrides, observed-average effective thresholds, and the requested-return feasibility warning that protects against unrealistic doctor-requested return dates.

Done (2026-06-09): added `web/src/test/businessDays.test.ts`; all four `web/src/domain` modules (businessDays, cdlCaseMetrics, cdlTurnaroundPolicy, executiveReportMetrics) now have dedicated unit coverage.

Done (2026-06-09): backend audit found no high-value untested branch (integration suites already assert conflicts, races, partial batches, role gates, and audit redaction). The native single-pass turnaround campaign shipped instead across `57e345e`, `c8b12aa`, `a7b2c93`, and `ab2a7e0` — doctor case list, doctor daily reports, Daily Summary late request, executive PDF, and daily lab PDF now build one turnaround evaluation context per render/report.

Done (2026-06-09): backend reporting business-day engine landed (`sync-backend/src/reporting/businessDays.ts`, 14 tests) — clinic-timezone day-key math matching the web/iOS calendar rules.

Done (2026-06-09): backend turnaround/overdue layer landed (`sync-backend/src/reporting/cdlTurnaround.ts`, 13 tests) with clinic-timezone boundary proof.

Done (2026-06-10): backend executive report metrics builder landed (`sync-backend/src/reporting/executiveReport.ts`, 9 tests) — the Goal 8 engine computation layer is complete (business days -> turnaround -> report builder).

Done (2026-06-10): gated `GET /v1/reports/executive` landed with preflight/PHI-gate enforcement and parity-map updates. The Goal 8 backend ladder (engine + gated API) is complete up to owner-gated steps.

Owner re-aim (2026-06-10): full iOS-capability phone-browser parity is now the top goal — see the `iOS Capability Parity Ladder` section above, which supersedes the earlier "owner-gated pause" assessment with a concrete work queue.

Done (2026-06-10): ladder item 1 — `web/src/domain/reportMailto.ts` + Reports page `Email report` / `Email CDL request` mailto draft links (iOS-matching subjects `CCM Daily Case Status Report - ...` and `CDL Late Cases Status Request - ...`, CRLF percent-encoded bodies, user-confirmed send, no recipients stored, no auto-send). Tests: `web/src/test/reportMailto.test.ts` (5) plus App integration assertions that the CDL draft href contains the eligible synthetic case and excludes the held one. Validation: `cd web && npm test` (9 files, 117 tests) and `cd web && npm run build` passed; hosted Web Sync CI run `27278383564` passed on `afc452d`; Render deploy `dep-d8km3b1o3t8c73evlhsg` from `afc452d` went live with bundle `assets/index-CLnE8yfA.js` containing the Email report / Email CDL request controls (web root HTTP 200).

Done (2026-06-10): ladder item 2 read-only step — viewer-gated `GET /v1/audit/cdl-cases` (strict `limit` 1..100, conflict events only, newest first; 4 backend tests) plus the web `Sync Review` sidebar page (`web/src/pages/SyncReviewPage.tsx`) with friendly reason labels, operation/field detail, open-case links for rows in the current sync view, and empty/error states (2 App integration tests). Validation: backend 28+1 files 267 tests + build; web 119 tests + build; hosted Web Sync CI run `27279479212` passed on `28b4472`; Render deploy `dep-d8kmc077f7vs73e0lttg` from `28b4472` went live and bundle `assets/index-RYP0gQD6.js` contains the Sync Review strings (web root HTTP 200). Honest scope note: backend-recorded conflict events are historical; the iPhone's live pending-review queue is iPhone-local, so resolve actions wait on a pending-review sync contract.

Done (2026-06-10, multi-agent fleet): four agents ran in parallel under the main loop's integration (haiku recon + three sonnet builders in isolated worktrees, no agent pushes). Shipped in one integrated batch: ladder item 7 web scan-to-receive (`web/src/domain/barcodeScan.ts`, `web/src/components/ScanReceiveButton.tsx`, CaseListPage toolbar wiring, 24 new tests, 143 web tests + build green in the main tree after integration review removed one dead ref; hosted Web Sync CI run `27280562333` passed on `7f9c6e9`; Render deploy `dep-d8kmk9f7f7vs73e0v1kg` went live with bundle `assets/index-DbIuzMU7.js` containing the Scan case / manual entry strings); ladder item 2 contract step (`docs/web-sync/pending-review-sync-contract.md`); ladder items 4-6 + 12 contract/inventory step (`docs/web-sync/device-owned-records-sync-contracts.md`, `docs/web-settings-parity-map.md`) with PHI-exclusion decisions verified against the Swift source.

Done (2026-06-10, fleet round 2): two sonnet agents in isolated worktrees delivered `sync-backend/src/validation/doctorContact.ts` and `sync-backend/src/validation/pendingReview.ts` with contract tests; integrated after review with 309 backend tests + build green in the main tree. Both modules chose stricter readings where the contracts were ambiguous (reject unknown reason codes; identifier-pattern conflictingFields so patient-identifier-shaped values fail; slash-date ISO strings rejected).

Done (2026-06-10, fleet round 3): two sonnet worktree agents delivered schema-only migrations `009_doctor_contacts.sql` and `010_pending_reviews.sql` with migration tests; integrated with 319 backend tests + build green in the main tree. Migrations auto-discover (no registration files needed) and production migration runs remain gated by RUN_MIGRATIONS_ON_START=false preflight enforcement.

Done (2026-06-10, fleet round 4): one sonnet worktree agent delivered the gated device-record routes — `sync-backend/src/routes/deviceRecords.ts` with POST/GET doctor-contact and pending-review sync routes, 404 for every role behind new default-false `DOCTOR_CONTACT_SYNC_ENABLED` / `PENDING_REVIEW_SYNC_ENABLED` flags; additive DoctorContactStore/PendingReviewStore seams implemented in MemoryCaseStore (Postgres mapper deferred to a later slice — enabling the flags against Postgres would no-op via the noop store, another reason the production gates stay required-false); resolution-request routes are 404 stubs; preflight + PHI gate require both flags explicitly false with covering tests; 26 new route tests. Integrated with 351 backend tests + build green.

Done (2026-06-10, fleet round 5): integration review first amended the DoctorContact contract with a doctorDisplayName join key (1dc49a7 - provider display names already sync on every CDL row, and without a join key the projection could not serve its own purpose); then two parallel sonnet agents delivered the Postgres mappers (postgres.ts implements both store seams; 10 new store tests; the round-4 noop-store caveat is now closed) and the web consumption layer (mailto To:/CC prefill from synced contacts with a "from iPhone sync" caption, live "Pending on iPhone" section on Sync Review, both degrading to exactly-prior behavior on 404; 4 new App tests). Integrated: 360 backend + 147 web tests and both builds green. Hosted proof: Web Sync CI `27282740412` (`1dc49a7`) and `27283360857` (`83db466`) passed; Render deploy `dep-d8kn9jb7uimc73b8ein0` went live with bundle `assets/index--XunVUCR.js` containing the prefill caption and live-pending strings; production API confirmed dark (`/v1/sync/doctor-contacts` and `/v1/sync/pending-reviews` both 404).

Done (2026-06-10, fleet round 6): a sonnet agent wrote the gated iOS push service (Swift, no local compile available) - `WebCDLDeviceRecordPushService` builds contract-shaped doctor-contact batches (chunked at 50, skips contacts without name/email) and metadata-only pending-review batches; `WebCDLSyncClient` gains both POST methods treating HTTP 404 as a silent no-op (backend flag off); a new default-OFF `deviceRecordPushEnabled` toggle on `WebCDLSyncConnectionSettings` gates the wiring after the dashboard-snapshot upload; 22 new Swift tests. Integrator normalized one Swift 5.7 shorthand binding to house style before pushing. Hosted proof first try: iOS Tests `27284754435` and Build iOS IPA `27284753803` passed on `11f32a6`.

Done (2026-06-10, fleet round 7): local-only case slip photo aid on the web quick-capture form (`web/src/components/CaseSlipPhotoAid.tsx`) - camera/file selection with preview thumbnail as a typing reference, explicitly never uploaded or stored (object URLs revoked on remove/replace/submit/cancel/unmount; component contains zero network or storage APIs by review), 8 unit tests + App integration test; 155 web tests + build green at integration. Photo UPLOAD parity remains intentionally out of scope until an owner-approved attachment contract exists (v1 sync rejects attachment payloads by design).

Done (2026-06-10, fleet round 8): web walkover batch send (`web/src/components/WalkoverBatchPanel.tsx`) - collapsible queue panel for operators with per-case checkboxes and a count-only result summary; field semantics verified line-by-line against the iOS `CDLWalkoverBatchService.applyBatch` (direction Outgoing, status at-CDL, sentToCdlAt now, nextWalkoverDate cleared); sequential conflict-aware updates through the existing case update route; 12 new tests; 167 web tests + build green at integration; hosted Web Sync CI `27286408523` passed on `a50407a`; Render deploy `dep-d8ko0hrbc2fs73cpselg` went live with bundle `assets/index-2zLdSrU4.js` containing the walkover-queue and photo-aid strings.

Done (2026-06-10, fleet round 9): offline quick-capture outbox - app-layer IndexedDB queue (`web/src/offline/caseOutbox.ts`, account+backend-scoped DB name, feature-detected no-op without IndexedDB) with sequential online replay (`outboxReplay.ts`: success removes, 409 removes+counts as conflict, network error halts and keeps remainder); New Case saves that fail with a network error while offline queue with a clear banner and a persistent "N queued offline" sidebar badge; replay fires on the window online event with a count-only summary. The service worker was NOT modified - the PWA no-API-caching boundary is intact (verified in diff). 23 new tests; 180 web tests + build green at integration; hosted Web Sync CI `27287243080` passed on `1cf0551`; Render deploy `dep-d8ko7il8nd3s73berio0` went live with bundle `assets/index-vZkVtzNv.js` containing the outbox strings.

Done (2026-06-10, fleet round 10): three parallel sonnet agents delivered the strict validation layers for the remaining device-owned record types - `sync-backend/src/validation/patient.ts` (identity ceiling enforced: fullName/dateOfBirth/phone/email/insurance fixtures each proven rejected), `taskItem.ts` (free-text title/notes proven rejected), and `operationalAsset.ts` (all six free-text owner/contact/notes fields proven rejected; https-only systemURL via URL-constructor check). Self-contained modules following the doctorContact precedent; integrated with 427 backend tests + build green.

Done (2026-06-10, fleet round 11): schema-only migrations `012_patients.sql`, `013_task_items.sql`, `014_operational_assets.sql` with migration tests including anchored excluded-column guards (no full_name/dob/phone/email/insurance on patients; no title/notes on task_items; none of the six free-text fields on operational_assets). Integrated with all backend tests + build green.

Done (2026-06-10, fleet round 12): gated push/list routes for all three new record types (/v1/sync/patients, /v1/sync/task-items, /v1/sync/operational-assets) - 404 for every role behind default-false PATIENT_SYNC_ENABLED / TASK_ITEM_SYNC_ENABLED / OPERATIONAL_ASSET_SYNC_ENABLED; MemoryCaseStore seams; preflight + PHI gate require all three explicitly false with covering tests; excluded-field payloads rejected 400. Integrated with 475 backend tests + build green.

Done (2026-06-10, fleet round 13): two parallel agents delivered the Postgres mappers for all three new stores (column-exact against migrations 012-014; 487 backend tests) and the iOS push extension (patients project displayKey/last4/riskLevel only; tasks without title/notes; assets without the six free-text fields; same default-OFF toggle and 404-silent-no-op). First red CI of the loop: two agent-written tests failed on the Mac runner - a bare "phone" substring colliding with the "iphone" updateSource value, and an empty-asset-name skip test contradicting the model rename behavior the agent itself had flagged. Both were test bugs (production code unchanged); fixed in `e821a39`. Hosted proof: Web Sync CI `27288667361` + Build iOS IPA `27288667474` on `47b207e`; iOS Tests `27289243834` on `e821a39`. ALL FIVE device-owned record types now have the complete gated pipeline: contract -> validation -> schema -> routes -> Postgres -> iOS push.

Done (2026-06-10, fleet round 14): read-only web "iPhone Records" page (`web/src/pages/DeviceRecordsPage.tsx`) with Patients / Tasks / Equipment tables fed by the gated GETs - task rows join to patient display keys, equipment shows the earliest of its five due dates, and every section degrades to a "Not synced yet - enable <FLAG> after owner approval" hint while its flag is dark; 184 web tests + build green at integration; hosted Web Sync CI `27290468991` on `d083924`; Render deploy `dep-d8kp31j7uimc73ba623g` live with bundle `assets/index-BD7g8teN.js` containing the iPhone Records strings.

Done (2026-06-10, fleet round 15, salvaged): gated backend data export - GET /v1/exports/backend-data (admin-only, 404 behind default-false BACKEND_EXPORT_ENABLED, preflight/PHI-gate required-false) returning a JSON snapshot of all synced records with a count-only backend_export audit action (added to the rerunnable audit-constraint migrations), plus an admin Export backend data button with download on the web Import page. The building agent died with a session restart; its worktree diff was salvaged, finished, and fixed at integration (audit metadata assertion targeted the audit event, not the export body; three inline web test fakes gained the new client method).

Incident + revert (2026-06-10): commit da8c629 "Fix iPhone sync pending review auto-resolution" (782 Swift lines from the pre-compaction session segment, never CI-verified) rode into main as an ancestor of the round-14 push and failed three iOS sync tests. Reverted in 5a40b4f; main returned fully green (Web Sync CI 27293386660, Build IPA 27293386630, iOS Tests 27293386646 on 52718e6; live deploy dep-d8kpshddt1ts73ab4v10, bundle assets/index-BSAwOL2S.js verified). Lesson recorded: never push with un-CI-verified ancestor commits in the lineage - check git log origin/main..HEAD before the first push of a session.

Done (2026-06-10, fleet round 16): the reverted da8c629 intent re-landed as `5386e49` with the three CI failures root-caused and reconciled - timestamp ties no longer auto-resolve genuine both-sides-changed conflicts (human review preserved), the safe invalid-tooth validation-rejection retry path is actually wired, and tombstone-vs-local-edit conflicts are excluded from auto-resolution and targeted pulls entirely; one da8c629 test expectation was updated with written justification to match the safety posture. First-attempt green: iOS Tests `27294974903`, Build iOS IPA `27294974996`.

Done (2026-06-10, fleet round 17, built by a HAIKU agent): web Settings page - turnaround-rule summary with Edit-in-Reports handoff, host-only connection info, a Sync surfaces panel showing each gated record type as Synced vs Dark (owner gate), and an About note that photo/OCR retention stays iPhone-only; 193 web tests; Web Sync CI `27296162521` on `c6a1d54`; deploy `dep-d8kqg8m7r5hc739a312g` live, bundle `assets/index-Bf-Zk2lW.js` verified.

Done (2026-06-10, fleet round 18, first-attempt green): the pending-review resolution-command pipeline - backend resolution-request routes activated behind the existing PENDING_REVIEW_SYNC_ENABLED flag (post/list-unacknowledged/acknowledge with web_resolution_request count-only audit, Memory+Postgres stores, 510 backend tests) and the gated iOS WebCDLSyncResolutionCommandService that polls advisory commands and applies them through the EXISTING resolve paths (iPhone authoritative; stale commands acknowledged without action; 404 = silent no-op; 8 new Swift tests). Proof: Web Sync CI 27296704105, Build iOS IPA 27296704209, iOS Tests 27296704107 on 275bdf7.

## OWNER ENABLEMENT EXECUTED (2026-06-10)

Tina granted full approval for items 1-4 of the parity report. Executed:
- Gate update `fd3c4aa`: DEVICE_RECORD_SYNC_OWNER_APPROVED_WINDOW exemption added to both production gates with covering tests (70 gate tests green; Web Sync CI passed).
- Production backend deploy `dep-d8kr2lv7f7vs7395fe2g` from `fd3c4aa` went live with a one-boot migration window (RUN_MIGRATIONS_ON_START temporarily true; idempotent migrate applied 008-014 + audit-constraint updates), then the window was closed (RUN_MIGRATIONS_ON_START=false, ALLOW_AUTO_MIGRATIONS=false) and health re-verified.
- Flags now TRUE in production with the owner window recorded: DOCTOR_CONTACT_SYNC_ENABLED, PENDING_REVIEW_SYNC_ENABLED, PATIENT_SYNC_ENABLED, TASK_ITEM_SYNC_ENABLED, OPERATIONAL_ASSET_SYNC_ENABLED.
- Verification: /health 200; all five /v1/sync surfaces + resolution-requests return 401 unauthenticated (live, auth-enforced); /v1/exports/backend-data and /v1/reports/executive still 404 (not part of the approval - remain dark).
- Data flow now waits on the iPhone side: install the latest unsigned IPA (run 27296704209 or newer) and enable the device-record push toggle in Settings -> Web Sync; the first sync populates doctor contacts, patients, tasks, equipment, and pending reviews, lighting up the already-deployed web surfaces.

## RX SCAN ROUND 2 (2026-06-11): stale-bundle root cause + auto-scan

Owner retried and still failed - root cause: her device ran a STALE cached bundle (installed PWAs / long-lived tabs never pick up deploys; the response-shape fix had deployed minutes after her test). Fixes in `307a730`: build-stamped bundles + emitted version.json + in-app Update-now banner polling every 5 minutes (no more invisible deploys, ever); scanning now starts AUTOMATICALLY on photo selection mirroring the iPhone (button is a manual re-scan; status reads Reading photo...). Live: deploy dep-d8m1e1q8qa3s73avf7d0, version.json serving, all strings verified in bundle, proxy warm at ~500ms. OUTSTANDING: the instant in-browser OCR + parser port (round 23) died at an agent session-token limit and is queued for re-run - until it lands, scans are auto + warm (~5-8s), not yet iPhone-instant.

## RX SCAN HOTFIX (2026-06-11)

Owner reported "scan failed - enter manually" on the first live Rx scan attempt. Root cause reproduced against the live AI proxy with synthetic data: the proxy REQUIRES non-empty ocr_text (the iPhone always supplies on-device Vision OCR; browsers cannot), so every web scan died at proxy validation (400 ocr_text is required -> relay 502). Fix `b899f01`: the relay substitutes an instructive placeholder directing the vision model to read all fields from the attached image (the proxy already sends the image at detail high - verified in ai-proxy source), upstream timeout raised 20s -> 45s for proxy cold starts, and the web retries once with a "warming up" notice. Verified: synthetic probe with the fixed payload returns 200 from the live proxy; the old empty-ocr_text payload reproduces the exact 400. Deploys: backend dep-d8lcohm9ujfc73a56fpg, web dep-d8lcrtl8nd3s73c0nse0 (bundle assets/index-EdxbvhAE.js). 580 backend + 227 web tests.

## ROUNDS 21-22 LIVE (2026-06-11)

Round 22 - Entra sign-in persistence fix (owner complaint: re-login required all the time). Diagnosis confirmed two root causes: (H4 primary) both Keychain stores used WhenUnlocked accessibility so locked-phone background sync could never read the session (errSecInteractionNotAllowed -> treated as signed out) - changed to AfterFirstUnlockThisDeviceOnly; (H2) Entra invalid_grant was retried forever instead of clearing the session for one clean re-auth - new sessionExpiredRequiresSignIn path, non-retriable, clears session+token with a user-facing message. Rotation/401/expiry/scopes verified clean. 7 new Swift tests; first-attempt green (iOS Tests 27352970457, Build IPA 27352971386 on 9d606ce). Takes effect when the owner installs the next IPA and signs in once more.

Round 21 - Phase 2 P1+P2 LIVE: web write routes for patients and task-items (CDL-style baseSyncVersion conflict semantics, web updateSource enforced, soft deletes, six new audit actions via migration 017; 579 backend tests) + interactive Patients and Tasks pages (search, risk/status filter chips, create/edit/soft-delete, per-row task status changes with 409 conflict toasts, overdue highlighting, patient picker; 227 web tests). Production: backend deploy dep-d8lc985dt1ts73a1chvg with one-boot 017 migration window (closed, health 200; POST /v1/sync/patients 401 unauth verified), web deploy dep-d8lcae9o3t8c73cgq20g (bundle assets/index-BQ_sW4zu.js verified). Known join limitation recorded: patients use UUID ids while CDL rows carry displayKey identifiers, so the patient detail panel links tasks but not CDL cases until a join key exists - candidate next slice.

## RX SCAN LIVE + PHASE 2 LADDER (2026-06-11, fleet round 20)

Owner feedback: "I still cannot scan an rx into the web app and many other things yet." Round 20 shipped the Rx scan end to end and re-audited the whole app from the user-action level.

Rx scan-to-case (LIVE): gated backend relay POST /v1/ai/extract-case (AI_EXTRACT_ENABLED + AI_EXTRACT_OWNER_APPROVED_WINDOW now true in production; AI_PROXY_URL points at the existing clinic-case-manager-ai-proxy; bearer token stays server-side and is redacted from logs; upstream errors map to 502 without echo; metadata-only ai_case_extraction audit via migration 016) + web "Scan & fill" on the New Case photo aid (client-side downscale to 2200px JPEG 0.68 mirroring iOS, fills only empty fields, .ai-filled marking with low-confidence review hints, "Clear scan fills" revert, availability probe so the button hides when the flag is dark). Proof: backend deploy dep-d8lbukflk1mc73cp9nn0 (route 401 unauth; migration window closed; health 200), web deploy dep-d8lbvrcvikkc73ck7190 (bundle assets/index-C8xcB_3Q.js contains the scan strings); 546 backend + 216 web tests.

PHASE 2 LADDER (from the fresh user-action audit; haiku-sourced - each slice re-verifies its own gap before building):
| # | Theme | Web gap |
|---:|---|---|
| P1 | Patients interactivity | No patient pages: list/search/risk filters, detail with linked cases/lab/appointments, create (incl. scan-assisted), edit, delete, notes |
| P2 | Tasks interactivity | No task creation, status changes, completion, deletion; no patient-linked task views |
| P3 | Lab interactivity | No quick-log entry, card scan-to-fill, queue filters, timers/steps, detail editing (row-level lab sync still dark by plan) |
| P4 | Case actions on web form/detail | No add-case button on list, no delete case, no clear-follow-up action, no case photo attach/view (attachment contract drafted) |
| P5 | Report exports + dispatch | No executive PDF generation, daily lab report export, doctor report dispatch view, source/timing filters |
| P6 | Settings depth | No report delivery config, lab settings, AI config UI, backup/restore surfaces (web export exists dark) |
| P7 | Appointments + agent chat | No appointment views/creation; no AgentView equivalent |
Audit corrections noted: scan-to-receive, walkover batch, and receive buttons ARE live on web (audit under-credited them); web add-case exists via the sidebar New Case button.

Sequencing note: P1/P2 write paths need patient/task WRITE routes (current sync surfaces are iPhone-push + web-read); web-originated edits require update routes with the same envelope/conflict semantics as cdl-cases - contract-consistent, owner window already covers the record types.

## ITEM 4 EXECUTION (2026-06-10, fleet round 19)

- Attachment contract drafted (haiku agent): `docs/web-sync/case-attachment-sync-contract.md` - maximal posture (sha256 content addressing, client-side EXIF strip, 2 MB cap, bytea storage to avoid a new BAA surface, authenticated-download-only outside the service worker, CASE_ATTACHMENT_SYNC_ENABLED=false + gates), grounded in the real ImageStorageService behavior; build follows its 6-step sequencing as future rounds.
- Lab write window OPEN: the runtime plan_s first write step (gated POST /v1/imports/lab-work-logs/commit - two-phase classify-then-write, idempotent upserts, compare-and-swap updates, metadata-only lab_work_log_import audit via migration 015; 522 backend tests) shipped as `dc07634`, deployed `dep-d8kr9gjtqb8s73a5el40` with a one-boot migration window (closed after), and LAB_WORKLOG_IMPORT_ENABLED + LAB_WORKLOG_OWNER_APPROVED_WINDOW are now TRUE in production. Verified: commit route 401 unauthenticated (live), row-sync push still 404 (hard-disabled per plan), health 200 after window close.
- Device proof: checklist delivered to the owner (install latest IPA, enable device-record push toggle, Sync Now, confirm Settings chips flip to Synced).

## LADDER TERMINAL STATE (2026-06-10)

Every ladder item is now COMPLETE, COMPLETE-BUT-DARK (built end-to-end, awaiting owner flag enablement), or OWNER-GATED:
- Complete and live on web: mailto dispatch (1), scan-to-receive (7), walkover batch (9), photo capture aid (8 core), offline create outbox (11 core), settings page (12 core), Sync Review + iPhone Records read-only surfaces.
- Complete but dark behind owner flags: doctor-contact/pending-review/patient/task/asset sync pipelines incl. iOS push + web views + mailto recipient prefill (2,4,5,6,12), backend export (10), executive report API, pending-review resolution commands (2).
- Owner-gated remainders: flag enablement for all of the above, photo attachment contract (8), lab write window (3), offline read/edit extensions (11, explicitly later slices), physical-device proofs, PHI production GO.
The owner-independent loop has no remaining unstarted safe slice. Next actions belong to the owner: enable flags per environment (each one lights up its already-deployed web surface), or open one of the gated windows. Keep backend writes-to-enabled-routes, report history schema, automatic email sends, row-level lab metrics, and any production deploy/live-asset action out of scope until separately reviewed or owner-approved.
