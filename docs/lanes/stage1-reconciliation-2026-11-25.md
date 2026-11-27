# Stage 1 reconciliation · 2026-11-25

Readiness plan Stage 1, step 1: preserve and reconcile under the single-writer rule. This record covers every dirty file, worktree, stash and open PR found on 2026-11-25.

- **Writer.** Claude Code (claude-opus-5-5) as T3 conductor.
- **Base.** `origin/main` = `faa16d7609c0bd443e847dc9cc8131768b6e34e3`, fetched 2026-11-25T20:45Z. The root checkout was moved from `codex/approved-quick-log`, which was clean and equal to its upstream, to `main` and fast-forwarded from `14a38ab7`.
- **Evidence.** A read-only content audit by Codex `gpt-6.2-sol`. Its decision-driving claims were then re-checked by seven independent refute-oriented verifiers (Claude, read-only, git objects only). Verdicts were 3 confirmed, 4 partly confirmed and 0 refuted, and the corrections are folded in below.
- **Scope.** Nothing was discarded, deleted, merged, pushed or deployed. The only changes are the recovery refs below and this commit.

**Disposition key.** REPRESENTED means no unique content and safe to retire later on Tina's OK. SUPERSEDED means main has a newer design, and listed hunks may still matter. NEEDED means unique content to carry forward in the named lane. PARKED means an owner decision is needed.

## Recovery references (local refs, not pushed)

| Ref | Commit | Preserves | Verified |
|---|---|---|---|
| `refs/ccm-recovery/2026-11-25/bounded-improvement-backend-staged` | `9d0abd52` | The 17 staged files in the `codex/bounded-improvement-backend` worktree index, with parent `ccbd3932` | `git diff --cached <ref>` is empty in that worktree, so the ref reproduces the staged contents exactly. The worktree index was left untouched. |
| `refs/ccm-recovery/2026-11-25/stash-0-8b9a9f27` | `8b9a9f27` | `stash@{0}`, parked 2026-10-21: CN lookup, Receive camera, Lab pan color and AI | Ref matches the stash SHA |
| `refs/ccm-recovery/2026-11-25/stash-1-4f43cc4e` | `4f43cc4e` | `stash@{1}`, the 2026-10-01 shared-plan review copy | Ref matches the stash SHA |
| `refs/ccm-recovery/2026-11-25/stash-2-fe959ff9` | `fe959ff9` | `stash@{2}`, prior work before the 2026-10-01 claim, including its untracked part | Ref matches the stash SHA |

Never push these refs with `--mirror`. `stash-2` holds untracked artifacts that include `tmp/pdfs/ds82_reference.pdf`, a DS-82 form that may hold personal data. It was not opened.

## Dirty files

| Location | Files | Disposition |
|---|---|---|
| `codex/bounded-improvement-backend` index | 17 staged paths, all preserved by the recovery ref; per-path dispositions below | **SUPERSEDED overall.** An early draft of the bounded improvement system that landed in `98bcbab6` and evolved on main. |
| All other worktrees | none | Clean |

### The 17 staged paths

"Landed verbatim" means the staged blob is the exact version that `98bcbab6` (the landing commit, 2026-08-20) added or changed to; main has changed it since unless noted. Lanes follow the `AGENTS.md` table: files named CaseProof belong to CaseProof, the rest of `sync-backend/` to Backend.

| Path | Staged blob | Main blob | Lane | Disposition |
|---|---|---|---|---|
| `sync-backend/.env.example` | `fab56d42` | `6f72a206` | Backend | **REPRESENTED.** Landed verbatim in `98bcbab6`; main has evolved. Placeholders only (`IMPROVEMENT_SYSTEM_ENABLED=false`, empty `IMPROVEMENT_HASH_SECRET`). |
| `sync-backend/src/app.ts` (shared) | `9c818f7e` | `06f9d71f` | Backend, integration owner | **SUPERSEDED.** Never landed as staged; main's wiring evolved from the landing version. Nothing to carry. |
| `sync-backend/src/config.ts` (shared) | `22d004a7` | `771fbc73` | Backend, integration owner | **REPRESENTED.** Landed verbatim in `98bcbab6`; main has evolved. |
| `sync-backend/src/db/migrations/035_bounded_improvement_system.sql` | `1ab19116` | `f8566ada` | Backend | **SUPERSEDED. Keep main's applied `035` byte-for-byte** (`f8566ada`, unchanged since `98bcbab6`). The staged draft adds `expires_at > received_at` and lacks main's fingerprint, receipt-quality and regression fields, account-kind checks and candidate foreign keys. If the `received_at` check is wanted, it goes in a new migration (043+). |
| `sync-backend/src/platform/caseProofPostgresAccountStore.ts` | `3f4c4b1e` | `129e2641` | CaseProof | **SUPERSEDED.** Main has fail-closed membership parsing and exact active-account and owner/admin checks. Nothing to carry. |
| `sync-backend/src/platform/improvementContracts.ts` | `5f8e77e4` | `96670316` | Backend | **SUPERSEDED, port with the store guard.** Carries the expiry helpers (`improvementEventIsExpired`, `improvementEventExpiresAt`, `improvementEventRetentionMs`) that the store guard below uses. |
| `sync-backend/src/platform/improvementStore.ts` | `e1c6f2fa` | `99e66594` | Backend | **SUPERSEDED.** Nothing to carry. |
| `sync-backend/src/platform/postgresImprovementStore.ts` | `491daf1d` | `8ba09a75` | Backend | **SUPERSEDED, one hunk worth porting (defense in depth, not a blocker).** Rejects already-expired events before opening a transaction (`ImprovementEventExpiredError`). On main only the route enforces the window. The staged global purge on ingest and looser candidate/promotion checks are superseded by main's cleanup, canary and evaluation logic. |
| `sync-backend/src/routes/improvement.ts` | `ccc7e47f` | `60347348` | Backend | **SUPERSEDED.** Nothing to carry. |
| `sync-backend/tests/caseproofLabDirectoryImportBoundary.test.ts` | `7e86484f` | `746f055e` | CaseProof | **REPRESENTED.** Landed verbatim in `98bcbab6`; main has evolved. |
| `sync-backend/tests/config.test.ts` | `8ed2a826` | `ec9bb2b2` | Backend | **REPRESENTED.** Landed verbatim in `98bcbab6`; main has evolved. |
| `sync-backend/tests/improvementContracts.test.ts` | `4961df63` | `63acce4e` | Backend | **SUPERSEDED.** Nothing to carry. |
| `sync-backend/tests/improvementMigration.test.ts` | `6d1f2ded` | `ed6ef61a` | Backend | **SUPERSEDED.** Nothing to carry. |
| `sync-backend/tests/improvementRoutes.test.ts` | `1cd0761d` | `d6ec3b9a` | Backend | **SUPERSEDED, one test intent worth carrying.** Runs each of six forbidden client rollback signals against viewer, operator, admin and owner; main tests them as viewer only. Test-only, no production change. |
| `sync-backend/tests/platformIndex.test.ts` | `0b34b517` | `0b34b517` | Backend | **REPRESENTED.** Identical to current main. |
| `sync-backend/tests/platformPostgresAccountStore.test.ts` | `7f362bcd` | `af648fbd` | Backend (tests the CaseProof account store; CaseProof collaborates) | **SUPERSEDED.** Nothing to carry. |
| `sync-backend/tests/postgresImprovementStore.test.ts` | `3ba54486` | `bff34db9` | Backend | **SUPERSEDED, port with the store guard.** Holds the already-expired-input test. |

## Worktrees

| Head | Branch / path | Disposition |
|---|---|---|
| `6c9599e7` | `codex/approved-quick-log` (root checkout, now on `main`) | **REPRESENTED · iPhone.** Tree identical to merged PR 151 `6fd45b95`. Branch kept on origin. |
| `ccbd3932` | `codex/bounded-improvement-backend` | Head is in main. The index is preserved as above. |
| `721d0a97` | `codex/docs-bounded-improvement` | **REPRESENTED.** Own commit paths are identical to `98bcbab6`. |
| `60cbed83` | `codex/bounded-improvement-web` | **REPRESENTED · Web/CaseProof.** Main carries the surface with tighter validation. |
| `c409b2b4` | `codex/m1-baseline-metadata` | **REPRESENTED · CI.** Doc-contract triggers and blocking tests are on main. |
| `1f219685` | `codex/caseproof-local-qc` (`.t3/worktrees`) | **NEEDED · iPhone lane, CaseProof collaborating.** The changes sit in `Sources/`, `Tests/` and `QA_CHECKLIST.md`, which the lane table assigns to iPhone. They are four unpushed local commits for manual send/receive QC with photo evidence, none of it on main. It is opt-in and off by default, so it is not Ready scope. Coordinate the backup files with PR 148. |
| `710f8773`, `054fc6e1`, `92d9fb20`, `391a5cea`, `09e96724`, `4a3368f1`, `68fcabb3` | `de02`, `clinic-ci-fix`, `ccm-walkover`, `ccm-doctor-selector`, `ccm-doctor-transfer`, `ccm-overdue-release`, `ccm-ui` | **REPRESENTED.** Each head is an ancestor of `faa16d76`. Keep `054fc6e1` for the Stage 1 patient, doctor and card fixture baseline. |
| `7ce4d0bd` | `eddie/improvement-release-bd83734` (no worktree) | Production API source: **89 behind and 13 ahead of main**. It holds gate, analysis, `041`/`042`, dependency and runbook work that main lacks. It is reconciled in Stage 2. A backend built from main alone would omit it. |

## Stashes

| Ref | Disposition |
|---|---|
| `stash-0-8b9a9f27` | **SUPERSEDED with unique hunks · iPhone.** (a) **Safety-relevant:** a no-card-bounds pan-color cap of `min(0.57, …)` for colored families. On main, `LabCasePanColorDetectionService` returns full confidence on that path, and the auto-select threshold is `0.58`. That means a colored card can auto-select a pan color and auto-map a doctor. Take this to the Stage 1 patient-matching/card baseline. (b) Optional-CN paperwork import with CN-insensitive duplicate keys, absent from main's import. (c) The 2048 px / 1.8 MB AI image policy, plus auto-fill of the empty patient field with a mandatory confirmation, are **PARKED** for an owner decision on image size and proxy limits. Main already has suggestion-style low-confidence reads. The stash will not apply cleanly. |
| `stash-1-4f43cc4e` | **REPRESENTED.** `AGENTS.md` is identical to main, and there is no untracked part. |
| `stash-2-fe959ff9` | **PARKED · CaseProof/Web/Backend.** Cleanup plus one useful regression (distinct per-packet progress with shuffled inputs). Its 19 untracked artifacts include screenshots, a CI helper and the DS-82 PDF. Tina should review them before anything is kept beyond the local ref. |

## Open pull requests

Behind/ahead counts are against `faa16d76`.

| PR | Head | Behind/ahead | Disposition · lane | Stage |
|---|---|---|---|---|
| 142 | `667970a9` | 5/2 | **NEEDED** · iPhone/Web/proxy. Patient identity conflicts, proxy error/log redaction, durable outbox acknowledgements | 1 (durable offline save) |
| 146 | `94757e6a` | 5/8 | **NEEDED** · Web/Backend. Explicit photo AI action, session invalidation, extraction bounds, import auth before buffering | 1 (photo wording) |
| 147 | `077325f7` | stacked on 146 | **NEEDED** · Backend. Verified PostgreSQL TLS and host checks | 1–2 |
| 148 | `4be6a32c` | stacked on 146 | **NEEDED** · iPhone. Backup and photo read bounds before allocation | 2 (backup) |
| 152 | `f5cb60d1` | 20/3 | **PARKED** · proxy. Terra model proposal; `ai-proxy/` is protected | — |
| 154 | `78401e36` | 5/5 | **NEEDED** · iPhone. Scan identity evidence and conflict abstention | 1 (scan behavior) |
| 155 | `bdee2928` | 10/1 | **NEEDED** · iPhone. Linked combo cases | 3 |
| 156 | `49a47905` | 7/4 | **SUPERSEDED as a patch · iPhone; Tina decided 2026-11-25: no.** A scan of a closed or received exact case, or of a different suffix, must not auto-select an open sibling. Main currently allows it. The iPhone lane ports PR 156's precedence onto main's six-digit design. Staff still see open siblings as choices, so main's QA rule "a received sibling must not hide an open case" holds, but nothing auto-receives. Confirm with the clinic lead under script 4. | 1 (scan behavior) |
| 157 | `5e76610b` | 5/1 | **PARKED** · CI. Time-boxed Picomatch audit exception | 1 (dependency audits) |
| 158 | `af41fd85` | 5/1 | **NEEDED** · Backend. Fastify and fast-uri lock refresh | 1 (dependency audits) |
| 159 | `a369f24c` | 5/2 | **NEEDED** · iPhone tests. Keyboard dismissal and save-alert fixes for the two failing `LabDoctorPickerUITests` | 1 (UI smoke) |
| 160 | `6a903199` | stacked on 157 | **REPRESENTED.** Its tree equals `2c8a0b14` | — |
| 164 | `329ce7f4` | 4/21 | **NEEDED** · Backend/deploy. PHI gate reviewed-env and target preflight | 2 (release reconcile) |
| 165 | `cf3f1f8d` | 4/22 | **NEEDED** · Backend. Admin analysis, `041`/`042`, and per-item capture age. See finding 1 | 2 (release reconcile); finding 1 now |
| 166 | `f835399f` | 4/43 | **PARKED** · release docs. Runbook; the unchecked `ls-tree` at R2b L299 fails safe (mismatch = stop). Reconcile it against the release-line runbook | 2 |
| 168 | `7672e4ea` | 5/1 | **REPRESENTED on main** by PR 162, which never time-prunes unsent events. Relevant only for a build-617 hotfix | — |
| 172 | `d917fe51` | 0/1 | **NEEDED.** The six `sync-backend/` files (improvement contracts, store, Postgres store, route and two tests) are Backend-owned. The two general docs, `docs/improvement/friction-digest.md` and `docs/improvement/weekly-opus-review.md`, are outside every lane, so their edits claim in `CHATGPT_CODEX_HANDOFF.md`. Eddie (CaseProof lane, improvement tracking) is the author. Before Eddie edits the Backend paths, the integration owner records the path claim in `shared-files.md`. Aggregate friction digest. **New since the plan appendix** | Backend, with CaseProof coordinating |

Recent merges, from GitHub metadata: PR 170 was merged into `eddie/improvement-release-bd83734` on 2026-11-24 19:07 UTC. It is in `7ce4d0bd`, not main, and the appendix did not list it. PR 171 was merged into main (`faa16d76`) on 2026-11-25 19:36 UTC, and the appendix already records it.

## Findings for Stage 1

1. **Improvement upload blocks for weeks on main (confirmed).** The iPhone outbox reserves events up to just under 179 days old (`Sources/Services/ImprovementEventOutbox.swift` L1152–1170). Main's backend rejects the **whole batch** with a 400 if any event is ≥ 90 days old (`sync-backend/src/routes/improvement.ts` L64–66, L99–100). The client treats the 400 as retain-and-retry. On each later run, `dequeueBatch` (L527–545) keeps the reservation while all its events stay inside the 179-day window. Once one ages out, it releases the reservation and re-reserves oldest first. So an eligible event blocks its batch from age 90 days until age 179 days. At 179 days the phone keeps it locally and skips it, and it is never uploaded. Successive events aging into the 90-day zone can keep newer uploads delayed for longer. Main's own comment (L1149–1151) says the server must change before upload is enabled. PR 165 makes capture age per-item, and the release branch's route is byte-identical to PR 165's. That fix belongs in the Stage 2 release reconcile. Until then, a phone build from main must not enable improvement upload against a main-built backend.
2. **Pan-color auto-select without card bounds (confirmed).** See `stash-0` (a). This is a candidate for the Stage 1 card baseline, because a wrong pan color can auto-map a doctor.
3. **Claims gap.** PRs 162, 163, 169 and 170 came from `eddie/*` branches and were merged by the `tinatsntx` GitHub account, with no matching claims in the handoff. PR 172 (same branch family) was updated today. Git cannot establish who operated those sessions. Under the lane rules, that work needs a lane assignment and claims in the lane files.
4. **A possible personal document** sits in `stash-2`'s untracked artifacts (finding noted above).

## Addendum · 2026-11-26 (main moved to `200ba681`)

Two PRs from `eddie/*` branches merged to `main` after the governance push, both by the `tinatsntx` account. Web Sync CI passed on both heads: [45731259676](https://github.com/tinatsntx/Clinic-Case-Manager/actions/runs/45731259676) for `52607660` and [45848961063](https://github.com/tinatsntx/Clinic-Case-Manager/actions/runs/45848961063) for `200ba681`.

- **PR 172** (`52607660`, merged 2026-11-26T00:47:34Z) adds the aggregate-only friction digest endpoint and the weekly review spec.
- **PR 173** (`200ba681`, merged 2026-11-26T15:25:28Z) reconciles the `7ce4d0bd` release line onto `main`:
  - Migrations 041 and 042 land byte-identical to `eddie/improvement-release-bd83734` (blobs `3ba6af4b` and `febc3f47`).
  - The CI ledger expectation is now 42.
  - The server capture-age cap is now 180 days and is checked per batch inside the store, so **Finding 1 is fixed on the backend**: an event inside the phone's 179-day window is no longer rejected for age.
- **Claims gap continues (Finding 3).** Neither PR has a lane claim. PR 173 edits the shared files `sync-backend/src/config.ts` and `.github/workflows/web-sync-ci.yml`, and the Backend-lane files `sync-backend/src/routes/sync.ts`, `sync-backend/src/db/migrate.ts` and `sync-backend/tests/cdlCaseSync.test.ts`, without an integration-owner claim. No clinic lane was writing at the time, so nothing conflicted. These are recorded after the fact in `shared-files.md`. From now on, Eddie's Backend or iPhone paths need a claim before the edit.

## Addendum 2026-11-27: PR closures (Tina approved)

- **Closed without merging:**
  - **157** and **160**: not needed. The audit is clean after the lock refresh.
  - **158**: ported as `c26329ef`.
  - **159**: the fix is on `main`, and iOS passes on `147cb308`.
  - **156**: declined. `main` keeps conservative Receive precedence instead.
- **Kept open:** 142 and 146 still carry needed work that is not on `main`. Their branches are the reference for it.
  - **142:** iPhone patient-identity conflict handling (`Sources/Services`, `Sources/Views`) and the proxy error and log redaction in `ai-proxy/`, which needs Tina's OK.
  - **146:** backend import authentication before buffering (`routes/imports.ts`, `importSessionService.ts`), the `ai-proxy/` changes, and the base branch that 147 and 148 are stacked on.
- **Done on `main`:** their web parts (explicit photo extraction, session isolation and expiry, durable outbox acknowledgement).
