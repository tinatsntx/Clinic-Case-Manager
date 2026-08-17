# Clinic Case Manager / CaseProof Claude Handoff

Updated: 2026-08-16

## Mission

Continue the existing CaseProof / Clinic Case Manager master goal. Do not replace, narrow, cancel, pause, or mark the master goal complete. Build coherent, visible, synthetic-safe beta capability and prove it before publication.

The product is not complete until a new lab can enter a controlled trial workspace, understand the workflow without Tina narrating it, complete a useful synthetic exercise, and have a clear path to a gated production pilot.

## Exact Starting State

- Branch: `main`
- Local `main` equals `origin/main` at `4ccbec7730ddae69db34a035657be6d41ba3a51d` until the publication-docs commit lands
- Do not reset history. Verify current local `main` still equals `origin/main` at startup.
- Expected worktree after this handoff publication: clean except unrelated untracked `tmp/` artifacts. Preserve them and never stage them.
- Last last-known-good published product baseline: `cf7aac2849c49a014c769e072d27e578c142d7ee`
- Exact-SHA Web Sync CI for that baseline: run `31982842963`, all four jobs passed.

## What Grok Just Implemented

Guided Review Inspection is **published**. Exact-SHA Web Sync CI run `31980748263` passed all four jobs for `4ccbec77`.

- Feature commit: `5f2a5aaee8d5baf92295545596b507aaca207a76`
- Inspect-on-open repair: `4121c773c67586f5ba413e9532be648f4219cab6`
- Browser-smoke locator repair / current HEAD: `4ccbec7730ddae69db34a035657be6d41ba3a51d`
- Contract: `docs/caseproof-synthetic-review-inspection.md`

In Internal Synthetic Test only, an accepted operator participant cannot finish Review by ticking the five existing packet-review checkboxes. Each current checkpoint becomes the one authoritative Trial Home action and is recordable only after that tester opens the matching existing surface in this verified actor/workspace browser session:

- `intake` / `evidence` → Case Packets (`caseproof-case-packets`)
- `missing` → Missing Info (`caseproof-missing-info`)
- `route` → External Exchange Drafts (`caseproof-exchange-drafts`)
- `review` → Trial Readout (`caseproof-trial-readout`)

Inspection is session-only React state and packet-scoped. Reload, actor change, workspace change, and a later packet do not inherit a prior packet's inspection. Already saved Review checkpoints remain saved. The existing review GET/PUT and ETag remain the only write. Regular `/caseproof/trial` checkbox behavior is unchanged. Published resolution and production-hold still gate route and human-ownership.

`Verify tester access` was audited by three agents and **not built**. Join, snapshot, and Trial Home already prove access. Using `/v1/me` as a display source would leak identity.

## First Required Action

Guided Review Inspection is already published. Do not rebuild it. Continue the master loop from current `main`.

- Feature: `5f2a5aaee8d5baf92295545596b507aaca207a76`
- Inspect-on-open repair: `4121c773c67586f5ba413e9532be648f4219cab6`
- Browser-smoke locator repair / current product baseline: `4ccbec7730ddae69db34a035657be6d41ba3a51d`
- Exact-SHA Web Sync CI: `31980748263` passed `backend`, `web`, `security-scan`, and `synthetic-staging`
- Contract: `docs/caseproof-synthetic-review-inspection.md`

Superseded failed Review Inspection runs `31975664048` on `5f2a5aae` and `31975952863` on `4121c773` are **not** current status. The remaining smoke defect was a `region` lookup for `CaseProof view` plus a follow-up Begin guided review without Prepare entry preview. Both are repaired in `4ccbec77`.

## Local Evidence Already Collected

These are local and exact-SHA CI facts for the published Review Inspection slice:

- Full web: `55` files, `783` passed.
- Full backend: `162` files, `1,724` passed plus `2` intentional skips.
- Focused Review Inspection domain, docs, and workbench tests passed.
- Exact-SHA Web Sync CI run `31980748263` passed `backend`, `web`, `security-scan`, and `synthetic-staging`.

## Published Product Capability Still In Force

The Internal Synthetic Test still includes the published missing-information resolution exercise at `310b1118` / CI `31822691407`. Later Review, handoff, Report-Back, and Readout stay closed until that marker is current. Owners see only the minimized stage. See `docs/caseproof-synthetic-missing-information-resolution.md`.

Provider-neutral OIDC and restricted-ingress contracts are already published. Do not rebuild them. Hosted P0 remains factual vendor/deployment work outside the safe local boundary.

## Next Safe Mission After CI

Prefer a visible participant exercise over another passive panel or docs-only guard.

Handoff Inspection, Review Inspection, Setup Inspection, production-hold, and resolution are published. Select the next strongest safe local product mission. Do not rebuild Verify tester access or those published slices. Third-party action-SHA pinning is a lower-value hardening fallback.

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
