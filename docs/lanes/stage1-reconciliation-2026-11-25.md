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

"Matches main history" means the staged blob equals a version that main once had (`git log origin/main --find-object=<blob>`). Main is newer in every case.

| Path(s) | Lane | Disposition |
|---|---|---|
| `sync-backend/src/db/migrations/035_bounded_improvement_system.sql` | Backend | **SUPERSEDED. Keep main's applied `035` (blob `f8566ada`) byte-for-byte.** The staged blob `1ab19116` is a different draft. It adds `expires_at > received_at` and lacks main's fingerprint, receipt-quality and regression fields, account-kind checks and candidate foreign keys. If the `received_at` check is wanted, it goes in a new migration (043+). |
| `sync-backend/src/platform/postgresImprovementStore.ts`, `sync-backend/src/platform/improvementContracts.ts`, `sync-backend/tests/postgresImprovementStore.test.ts` | Backend | **SUPERSEDED, with one hunk worth porting (defense in depth, not a blocker).** The store rejects already-expired events before opening a transaction, using the contract expiry helpers and `ImprovementEventExpiredError`, and has a test for it. On main only the route enforces the window. Port the guard together with its test. The staged global purge on ingest and the looser candidate/promotion checks are superseded by main's cleanup, canary and evaluation logic. |
| `sync-backend/src/routes/improvement.ts`, `sync-backend/tests/improvementRoutes.test.ts` | Backend | **SUPERSEDED, with one test intent worth carrying.** The staged route test runs each of six forbidden client rollback signals against viewer, operator, admin and owner. Main tests them as viewer only. Carry that role matrix as a test. No production change is needed. |
| `sync-backend/src/platform/improvementStore.ts`, `sync-backend/tests/improvementContracts.test.ts`, `sync-backend/tests/improvementMigration.test.ts` | Backend | **SUPERSEDED.** Main has stricter version-token validation, fingerprint replay conflicts and receipt-backed gates. Nothing to carry. |
| `sync-backend/src/app.ts`, `sync-backend/src/config.ts` (shared files), `sync-backend/.env.example` | Backend (integration owner for shared files) | **SUPERSEDED.** Main's wiring and configuration evolved from these. `config.ts` and `.env.example` match main history (`6c2f791c`, `fed7a3f5`). The staged `.env.example` holds placeholders only. Nothing to carry. |
| `sync-backend/tests/config.test.ts`, `sync-backend/tests/platformIndex.test.ts` | Backend | **REPRESENTED.** These match main history (`6c2f791c`) or are identical to main. |
| `sync-backend/src/platform/caseProofPostgresAccountStore.ts`, `sync-backend/tests/platformPostgresAccountStore.test.ts` | CaseProof | **SUPERSEDED.** Main has fail-closed membership parsing and the exact active-account and owner/admin checks. Nothing to carry. |
| `sync-backend/tests/caseproofLabDirectoryImportBoundary.test.ts` | CaseProof | **REPRESENTED.** Matches main history (`8f163a1a`). |

## Worktrees

| Head | Branch / path | Disposition |
|---|---|---|
| `6c9599e7` | `codex/approved-quick-log` (root checkout, now on `main`) | **REPRESENTED · iPhone.** Tree identical to merged PR 151 `6fd45b95`. Branch kept on origin. |
| `ccbd3932` | `codex/bounded-improvement-backend` | Head is in main. The index is preserved as above. |
| `721d0a97` | `codex/docs-bounded-improvement` | **REPRESENTED.** Own commit paths are identical to `98bcbab6`. |
| `60cbed83` | `codex/bounded-improvement-web` | **REPRESENTED · Web/CaseProof.** Main carries the surface with tighter validation. |
| `c409b2b4` | `codex/m1-baseline-metadata` | **REPRESENTED · CI.** Doc-contract triggers and blocking tests are on main. |
| `1f219685` | `codex/caseproof-local-qc` (`.t3/worktrees`) | **NEEDED · CaseProof lane (iPhone integration).** Four unpushed local commits for manual send/receive QC with photo evidence, none of it on main. It is opt-in and off by default, so it is not Ready scope. Coordinate the backup files with PR 148. |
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
| 156 | `49a47905` | 7/4 | **SUPERSEDED · iPhone; owner decision.** Main deliberately lets an open sibling win over a closed or received exact match, and matches a different open suffix. PR 156 blocks both. Decide this with the clinic lead under script 4 ("never receives the wrong case"). | 1 (scan behavior) |
| 157 | `5e76610b` | 5/1 | **PARKED** · CI. Time-boxed Picomatch audit exception | 1 (dependency audits) |
| 158 | `af41fd85` | 5/1 | **NEEDED** · Backend. Fastify and fast-uri lock refresh | 1 (dependency audits) |
| 159 | `a369f24c` | 5/2 | **NEEDED** · iPhone tests. Keyboard dismissal and save-alert fixes for the two failing `LabDoctorPickerUITests` | 1 (UI smoke) |
| 160 | `6a903199` | stacked on 157 | **REPRESENTED.** Its tree equals `2c8a0b14` | — |
| 164 | `329ce7f4` | 4/21 | **NEEDED** · Backend/deploy. PHI gate reviewed-env and target preflight | 2 (release reconcile) |
| 165 | `cf3f1f8d` | 4/22 | **NEEDED** · Backend. Admin analysis, `041`/`042`, and per-item capture age. See finding 1 | 2 (release reconcile); finding 1 now |
| 166 | `f835399f` | 4/43 | **PARKED** · release docs. Runbook; the unchecked `ls-tree` at R2b L299 fails safe (mismatch = stop). Reconcile it against the release-line runbook | 2 |
| 168 | `7672e4ea` | 5/1 | **REPRESENTED on main** by PR 162, which never time-prunes unsent events. Relevant only for a build-617 hotfix | — |
| 172 | `d917fe51` | 0/1 | **NEEDED** · Backend/CaseProof tracking. Aggregate friction digest. **New since the plan appendix** | CaseProof lane |

Merged since the appendix: PR 170, into `eddie/improvement-release-bd83734`, so it is in `7ce4d0bd` and not main. (The appendix already recorded PR 171 as merged into main at `faa16d76`.)

## Findings for Stage 1

1. **Improvement upload blocks for weeks on main (confirmed).** The iPhone outbox reserves events up to just under 179 days old (`Sources/Services/ImprovementEventOutbox.swift` L1152–1170). Main's backend rejects the **whole batch** with a 400 if any event is ≥ 90 days old (`sync-backend/src/routes/improvement.ts` L64–66, L99–100). The client treats the 400 as retain-and-retry. On each later run, `dequeueBatch` (L527–545) keeps the reservation while all its events stay inside the 179-day window. Once one ages out, it releases the reservation and re-reserves oldest first. So any queued event aged 90–179 days blocks newer uploads for up to about 89 days. After that, the event is held locally and never uploaded. Main's own comment (L1149–1151) says the server must change before upload is enabled. PR 165 makes capture age per-item, and the release branch's route is byte-identical to PR 165's. That fix belongs in the Stage 2 release reconcile. Until then, a phone build from main must not enable improvement upload against a main-built backend.
2. **Pan-color auto-select without card bounds (confirmed).** See `stash-0` (a). This is a candidate for the Stage 1 card baseline, because a wrong pan color can auto-map a doctor.
3. **Claims gap.** PRs 162, 163, 169 and 170 came from `eddie/*` branches and were merged by the `tinatsntx` GitHub account, with no matching claims in the handoff. PR 172 (same branch family) was updated today. Git cannot establish who operated those sessions. Under the lane rules, that work needs a lane assignment and claims in the lane files.
4. **A possible personal document** sits in `stash-2`'s untracked artifacts (finding noted above).
