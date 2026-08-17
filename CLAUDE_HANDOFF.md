# Clinic Case Manager / CaseProof Claude Handoff

Updated: 2026-08-17

## Mission

Continue the existing CaseProof / Clinic Case Manager master goal. Do not replace, narrow, cancel, pause, or mark the master goal complete. Build coherent, visible, synthetic-safe beta capability and prove it before publication.

The product is not complete until a new lab can enter a controlled trial workspace, understand the workflow without Tina narrating it, complete a useful synthetic exercise, and have a clear path to a gated production pilot.

## Exact Starting State

- Branch: `main`
- Local `main` equals `origin/main` at `3736fc1561319c554b1d02b5cfef0784eac17d75` until this handoff-docs commit lands
- Do not reset history. Verify current local `main` still equals `origin/main` at startup.
- Expected worktree after this handoff publication: clean except unrelated untracked `tmp/` artifacts. Preserve them and never stage them.
- Last last-known-good published product baseline: `cf7aac2849c49a014c769e072d27e578c142d7ee`
- Exact-SHA Web Sync CI for that baseline: run `31982842963`, all four jobs passed
- Docs publish for that baseline: `3736fc1561319c554b1d02b5cfef0784eac17d75`; exact-SHA Web Sync CI run `31983251784` passed all four jobs

## What Grok Just Implemented

Guided Handoff Inspection is **published**. Exact-SHA Web Sync CI run `31982842963` passed all four jobs for `cf7aac28`. Docs publish `3736fc15` / CI `31983251784` also passed.

- Feature commit: `95300d22b628cb09b875e22270f18a449e1ac8bc`
- Trial Home settle repair / product baseline: `cf7aac2849c49a014c769e072d27e578c142d7ee`
- Docs publish: `3736fc1561319c554b1d02b5cfef0784eac17d75`
- Contract: `docs/caseproof-synthetic-handoff-inspection.md`

In Internal Synthetic Test only, after Review is `15/15`, an accepted operator participant cannot finish the Review-stage manual-handoff gate by clicking Prepare rehearsal or Record rehearsal. Each current transition becomes the one authoritative Trial Home action and is recordable only after that tester opens External Exchange Drafts in this verified actor/workspace browser session:

- `rehearsal_prepared` → External Exchange Drafts (`caseproof-exchange-drafts`) then **Prepare this rehearsal**
- `rehearsal_recorded` → External Exchange Drafts (`caseproof-exchange-drafts`) then **Record this rehearsal**

Inspection is session-only React state, scoped to actor, workspace, packet, and next state. Reload, actor change, workspace change, a later packet, and the other transition do not inherit a prior inspection. Already saved rehearsal states remain saved. The existing handoff GET/PUT and ETag remain the only write. Regular `/caseproof/trial` rehearsal-widget behavior is unchanged. Published Review Inspection, resolution, and production-hold still apply.

Superseded failed Handoff run `31982409874` on feature SHA `95300d22` is **not** current status. The browser smoke timed out at `SYN-TRIAL-001 inspect handoff surface rehearsal_prepared` while Trial Home was still settling. Repair `cf7aac28` waits through that settle and accepts an already-inspected or Regular Trial rehearsal action.

Guided Review Inspection remains published at feature `5f2a5aae` with repairs `4121c773` and `4ccbec77`; exact-SHA Web Sync CI `31980748263` and docs CI `31981247309` passed. Do not rebuild it. Superseded failed Review runs `31975664048` and `31975952863` are not current status.

`Verify tester access` was audited by three agents and **not built**. Join, snapshot, and Trial Home already prove access. Using `/v1/me` as a display source would leak identity.

## First Required Action

Guided Handoff Inspection is already published. Do not rebuild it. Continue the master loop from current `main`.

1. Verify local `main` equals `origin/main`.
2. Preserve untracked `tmp/`.
3. Run a short multi-agent audit and select the next strongest honest, runnable, safe local product mission.
4. Implement, test, independently review, commit on `main`, guarded push, and wait for exact-SHA Web Sync CI before calling the next slice published.

Do not start hosted/vendor/DNS/ingress/paid work. Those remain outside the safe local boundary.

## Local Evidence Already Collected

These are local and exact-SHA CI facts for the published Handoff Inspection slice:

- Full web: `56` files, `788` passed.
- Full backend: `162` files, `1,724` passed plus `2` intentional skips.
- Focused Handoff Inspection domain, docs, allowlist, runner, and workbench tests passed.
- Exact-SHA Web Sync CI run `31982842963` passed `backend`, `web`, `security-scan`, and `synthetic-staging`.
- Docs publish CI run `31983251784` passed all four jobs.

## Published Product Capability Still In Force

Do not rebuild these published slices:

- Guided Handoff Inspection — `docs/caseproof-synthetic-handoff-inspection.md`
- Guided Review Inspection — `docs/caseproof-synthetic-review-inspection.md`
- Guided Setup Inspection — `docs/caseproof-synthetic-setup-inspection.md`
- Synthetic production-hold — `docs/caseproof-synthetic-production-hold.md`
- Missing-information resolution — `docs/caseproof-synthetic-missing-information-resolution.md`
- Provider-neutral OIDC and restricted-ingress contracts

The Internal Synthetic Test still includes the published missing-information resolution exercise at `310b1118` / CI `31822691407`. Later Review, handoff, Report-Back, and Readout stay closed until that marker is current and production-hold is `continue_human_review`. Owners see only the minimized stage.

Hosted P0 remains factual vendor/deployment work outside the safe local boundary. Never turn committed contract evidence into a claim of live provider, ingress, identity, or outside-lab proof.

## Next Safe Mission After This Handoff

Prefer a visible participant exercise over another passive panel or docs-only guard.

A Grok planning pass named **Guided Report-Back Inspection** as a later honest candidate: the five fixed Report-Back choices can still be answered without opening the matching existing surfaces. It is **not** the next action until Handoff Inspection is left alone and a fresh audit confirms it is still the highest-value safe local blocker. Do not start it automatically.

Do not rebuild Verify tester access. Third-party action-SHA pinning in `.github/workflows/caseproof-hosted-admission.yml` is useful hardening but lower product value unless no honest visible local capability remains.

Actual internal-user observations supersede these defaults. Record them as human observations, never fabricated completion evidence.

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
- `docs/caseproof-synthetic-handoff-inspection.md`
- `docs/caseproof-synthetic-review-inspection.md`
- `docs/caseproof-synthetic-setup-inspection.md`
- `docs/caseproof-internal-synthetic-test.md`
- `docs/caseproof-synthetic-missing-information-resolution.md`
- `docs/caseproof-synthetic-production-hold.md`
