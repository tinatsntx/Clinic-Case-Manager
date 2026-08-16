# Clinic Case Manager / CaseProof Claude Handoff

Updated: 2026-08-16

## Mission

Continue the existing CaseProof / Clinic Case Manager master goal. Do not replace, narrow, cancel, pause, or mark the master goal complete. Build coherent, visible, synthetic-safe beta capability and prove it before publication.

The product is not complete until a new lab can enter a controlled trial workspace, understand the workflow without Tina narrating it, complete a useful synthetic exercise, and have a clear path to a gated production pilot.

## Exact Starting State

- Branch: `main`
- Local `main` equals `origin/main` at `f5d1b831aba42bad71e33a3d10e3ecec19a90b4b` until the publication-docs commit lands
- Do not reset history. Verify current local `main` still equals `origin/main` at startup.
- Expected worktree after this handoff publication: clean except unrelated untracked `tmp/` artifacts. Preserve them and never stage them.
- Last last-known-good published product baseline: `310b1118d4ffff2efc41ba89e3d1ad6d92fa9bb8`
- Exact-SHA Web Sync CI for that baseline: run `31822691407`, all four jobs passed.

## What Grok Just Implemented

Guided Setup Inspection is **published**. Exact-SHA Web Sync CI run `31967551596` passed all four jobs for `f5d1b831`.

- Feature commit: `0103e52486f59d4de929d31fb3e99cceac486788`
- CI repair commit / current HEAD: `85c1cc60bd9b3ce2341bddd716426c7724c7d26d`
- Contract: `docs/caseproof-synthetic-setup-inspection.md`

In Internal Synthetic Test only, an accepted operator participant cannot finish Setup by ticking the four existing onboarding checkboxes. Each current step becomes the one authoritative Trial Home action and is recordable only after that tester opens the matching existing surface in this verified actor/workspace browser session:

- `review-demo-workflow` → Synthetic Demo Workflow (`caseproof-demo-workflow`)
- `inspect-packet-readiness` → Synthetic Trial Workbench (`caseproof-synthetic-workbench`)
- `review-closed-actions` → Workflow Boundaries (`caseproof-workflow-boundaries`)
- `identify-next-safe-action` → Next Safe Action (`caseproof-next-safe-action`)

Inspection is session-only React state. Reload, actor change, and workspace change clear it. Already saved onboarding steps remain saved. The existing onboarding GET/PUT and ETag remain the only write. Regular `/caseproof/trial` checkbox behavior is unchanged.

`Verify tester access` was audited by three agents and **not built**. Join, snapshot, and Trial Home already prove access. Using `/v1/me` as a display source would leak identity.

## First Required Action

Do not start a new product mission until you have verified exact-SHA Web Sync CI for `85c1cc60bd9b3ce2341bddd716426c7724c7d26d`.

- Current candidate run: `31966151940`
- URL: https://github.com/tinatsntx/Clinic-Case-Manager/actions/runs/31966151940
- Snapshot at handoff write time: `backend` success, `security-scan` success, `web` tests success and production build in progress, `synthetic-staging` stack start/OIDC/concurrency success and browser rehearsal in progress.
- Do not treat that snapshot as completion. Confirm all four jobs on the exact SHA before calling Setup Inspection published.

Superseded failed run `31965927285` on feature SHA `0103e524` is **not** current status. It failed for three reasons:

1. Backend static allowlist `sync-backend/tests/caseproofAccountScopesEndpointStaticBoundary.test.ts` needed the new domain file. Fixed in `85c1cc60`.
2. Web production `tsc -b` failed on `Object is possibly 'null'` in `web/src/test/caseProofSyntheticTrialSetupInspection.test.ts`. Fixed in `85c1cc60`.
3. `synthetic-staging` failed while starting the isolated stack; later log review then saw empty logs. That start later succeeded on run `31966151940`. Do not treat the failed start as a product defect unless the new run reproduces it.

If `31966151940` is green, record the exact SHA and run ID in the authoritative docs, then continue the master loop. If it fails, fix the real defect on `main`, do not weaken tests, and do not start a second product mission.

## Local Evidence Already Collected

These are local or partial CI facts, not publication:

- Web suite after the feature: `54` files, `774` then `775` passed.
- Focused workbench plus domain after isolation repair: `133` passed.
- Web production typecheck `npx tsc -b` passed after the CI repair.
- Focused backend docs/static tests passed, including `caseproofAccountScopesEndpointStaticBoundary.test.ts` and `caseproofSyntheticSetupInspectionDocs.test.ts`.
- Full backend was not re-run locally after the repair; CI `backend` on `85c1cc60` passed.
- Independent correctness review: no remaining issue.
- Independent security review found one same-tab inspect re-credit after actor/workspace change. That was repaired before push by recording inspection only when the focused target newly changes and the inspection state is already bound to the current actor/workspace. A same-tab actor-change test covers it.

## Published Product Capability Still In Force

The Internal Synthetic Test still includes the published missing-information resolution exercise at `310b1118` / CI `31822691407`. Later Review, handoff, Report-Back, and Readout stay closed until that marker is current. Owners see only the minimized stage. See `docs/caseproof-synthetic-missing-information-resolution.md`.

Provider-neutral OIDC and restricted-ingress contracts are already published. Do not rebuild them. Hosted P0 remains factual vendor/deployment work outside the safe local boundary.

## Next Safe Mission After CI

Prefer a visible participant exercise over another passive panel or docs-only guard.

Leading candidate: a participant-owned synthetic production-hold choice after the published missing-information resolution. After the existing resolution marker is current for the exact missing-information packet, show one participant-only fixed choice such as `hold_for_missing_information` or `continue_human_review`. Bind it to current resolution/Review revision, actor, workspace, membership, invitation, and summary. Do not change packet facts. Owner projection stays identity-free. Reset/retest/rollback must include any new row.

Do not rebuild Verify tester access. Third-party action-SHA pinning in `.github/workflows/caseproof-hosted-admission.yml` is useful hardening but lower product value.

## Hard Boundaries

Do not perform or enable:

- PHI or real patient identifiers
- production enablement or deployment
- provider/vendor configuration
- DNS or ingress mutation
- paid services or paid actions
- sending, email delivery, or automatic invitations
- uploads or storage expansion
- public links
- real lab exchange
- real-case AI or clinical/diagnostic behavior
- VA or external data sharing
- destructive production actions

Demo and trial work remains synthetic-only. Raw join codes stay memory-only and disappear on reload, identity change, reset, or replacement.

Do not fabricate human observations, identity proof, independent completion, outside-lab validation, or production readiness.

## Required Working Method

- Work directly on `main`. Do not create a PR or feature branch.
- Never trigger GitHub Code Review automatically.
- Use multiple scoped subagents for every nontrivial mission.
- Assign the strongest available Claude model, typically Opus, to architecture, security, account isolation, concurrency, and difficult debugging.
- Assign a balanced Claude model, typically Sonnet, to bounded UI, API, and test implementation.
- Assign a smaller/faster Claude model, typically Haiku, to repository mapping, routine docs, static checks, and narrow review.
- Keep one primary writer. Other agents should be read-only reviewers or have clearly disjoint write scopes.
- Close every helper when its findings are incorporated.
- Batch related work into the fewest coherent commits.
- Run focused checks first, then all affected full suites and realistic browser/API proof.
- Do not weaken tests to get green.
- Preserve account isolation, ETags, human-review gates, memory-only codes, and fail-closed ambiguity.

## Direct-Main Publication Contract

Before every push:

1. Inspect `git status`, the complete diff, and staged paths.
2. Exclude `tmp/` and all unrelated artifacts.
3. Run local tests, builds, Compose checks, `git diff --check`, secret/PHI-shaped scans, and artifact guards appropriate to the change.
4. Commit the coherent batch locally.
5. Run `git fetch origin`.
6. If `origin/main` moved, merge `origin/main` into local `main`, resolve conflicts, and rerun affected checks.
7. Never force-push or rewrite history.
8. Push directly with `git push origin main`.
9. Verify local HEAD equals `refs/heads/main` remotely.
10. Verify all exact-SHA Web Sync CI jobs before calling the mission published.

After a successful mission, update the authoritative source-of-truth docs and continue the master loop to the next safe beta blocker. A milestone never completes the overall goal.

## Read First

Read these in full before editing:

- `AGENTS.md`
- `CLAUDE_HANDOFF.md`
- `CLAUDE_CONTINUATION_PROMPT.md`
- `GROK_HANDOFF.md`
- `MASTER_GOAL_PROMPT.md`
- `VISION.md`
- `.codex/mastermind-packet.md`
- `session-status.md`
- `CHATGPT_CODEX_HANDOFF.md`
- `docs/vision-goal-loop-status.md`
- `docs/caseproof-platform-roadmap.md`
- `docs/caseproof-onboarding-and-trial-readiness.md`
- `docs/first-human-trial-protocol.md`
- `docs/caseproof-synthetic-setup-inspection.md`
- `docs/caseproof-internal-synthetic-test.md`
- `docs/caseproof-synthetic-missing-information-resolution.md`
