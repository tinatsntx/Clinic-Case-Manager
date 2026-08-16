# Clinic Case Manager / CaseProof Grok Handoff

Updated: 2026-08-16

## Mission

Continue the existing CaseProof / Clinic Case Manager master goal. Do not replace, narrow, cancel, pause, or mark the master goal complete. Build coherent, visible, synthetic-safe beta capability and prove it before publication.

The product is not complete until a new lab can enter a controlled trial workspace, understand the workflow without Tina narrating it, complete a useful synthetic exercise, and have a clear path to a gated production pilot.

## Exact Starting State

- Branch: `main`
- Verified product baseline: `310b1118d4ffff2efc41ba89e3d1ad6d92fa9bb8`
- The handoff itself is published in a later documentation commit. At startup, verify current local `main` equals `origin/main`; do not reset back to the product baseline.
- Expected worktree after handoff publication: clean except unrelated untracked `tmp/` artifacts. Preserve them and never stage them.
- Feature commit: `bfa87aa8e13d743b2718073e64e2ef4e9f96098e`
- Browser-proof repair: `310b1118d4ffff2efc41ba89e3d1ad6d92fa9bb8`
- Exact-SHA Web Sync CI: run `31822691407`, all four jobs passed.
- CI jobs: `backend`, `web`, `security-scan`, and the complete `synthetic-staging` lifecycle.

The first feature CI run, `31821631324`, found a Linux-only lazy-route race in the mobile viewer browser proof. The repair binds Trial selection to `/caseproof/trial`, waits for the newly mounted active control, and has a static regression assertion. Do not remove this route-bound wait or mistake the failed superseded run for current status.

## Current Product Candidate

The Internal Synthetic Test Setup path is now an inspect-then-record exercise. The accepted tester must open the matching existing surface before each current onboarding checkbox can be saved. Inspection is session-only. The existing onboarding write remains the only persistence. Verify tester access was inspected and not built because join, snapshot, and Trial Home already prove access. See `docs/caseproof-synthetic-setup-inspection.md`.

## Published Product Capability

The Internal Synthetic Test now includes a participant-owned missing-information resolution exercise:

- A separately authenticated accepted tester completes the first three fixed Review checkpoints for the exact synthetic missing-information packet.
- The tester then receives one visible `Record synthetic resolution` action.
- The bodyless write is bound to the current Review ETag.
- The backend binds the action to the exact actor, workspace, membership, invitation, summary, and Review state.
- Later Review checkpoints, handoff, Report-Back, and Readout remain closed until the marker exists.
- Duplicate, stale, contradictory, incomplete, or cross-workspace state fails closed.
- Follow-up retest preparation removes the prior marker atomically before reopening Review.
- Reset, rollback, restore, and migration rehearsal include the new table.
- The owner continues to receive only the minimized server-derived stage. No participant identity or resolution payload is exposed.
- Pino explicitly redacts `claimCode` and nested `*.claimCode`.

The source contract is `docs/caseproof-synthetic-missing-information-resolution.md`.

This is controlled internal synthetic usability capability only. It is not identity proof, independent human completion, outside-lab validation, clinical correctness, approval, production readiness, or PHI authority.

## Verification Evidence

- Full backend: `161` test files, `1,712` passed, `2` intentional skips.
- Full web: `53` test files, `766` passed.
- Documentation contracts: `65` files, `438` passed.
- Backend and web production builds passed.
- Both npm audits reported zero vulnerabilities.
- Both Compose validations passed.
- Real migration upgrade/idempotence/rollback rehearsal passed.
- Real PostgreSQL API lifecycle and concurrency proof passed.
- Claim-versus-reset, replacement-versus-claim, observation, and follow-up races passed with no dangling membership or reusable code.
- Production-browser owner, participant, and viewer journeys passed at 1440px, 390px, and 320px.
- Exact `72`-event destructive rollback/restore evidence passed.
- Restored and reset smoke passed.
- Nonempty 13-pattern privacy-log review passed.
- Changed-line secret and PHI-shaped scans passed.
- No retained claim-code or participant-identifier proof artifact was created.
- Teardown ended with zero scoped containers and zero scoped volumes.

## Hosted Admission Reality

Do not rebuild work that is already complete:

- Backend OIDC verifies issuer, audience, remote JWKS, subject, scalar role, and MFA claims.
- Web OIDC uses authorization-code PKCE.
- Provider-neutral OIDC admission preflight is published.
- Restricted-ingress capability preflight is published.
- Hosted acceptance uses a protected external-OIDC post-login handoff and contains no hosted synthetic-role-selector bootstrap.
- Dormant preflights run in Web Sync CI.

The remaining hosted P0 blocker is factual external state: a configured provider, supported restricted ingress, admitted resources, exact reviewed origins/CIDRs, named operations ownership, deployment, and one protected hosted synthetic run. Those actions require vendor or deployment work and remain outside this handoff's safe local boundary.

Never turn committed contract evidence into a claim of live provider, ingress, identity, or outside-lab proof.

## Current Handoff

Grok paused here and handed the live loop to Claude. Use `CLAUDE_HANDOFF.md` and `CLAUDE_CONTINUATION_PROMPT.md`. Current `main` is `85c1cc60`. Setup Inspection is implemented, not published, until exact-SHA CI run `31966151940` finishes green.

## Next Safe Mission Selection

After Guided Setup Inspection is published, continue the master loop. Prefer the next honest visible participant exercise, such as a participant-owned synthetic production-hold choice after the published missing-information resolution. Do not rebuild Verify tester access. Do not treat SHA pinning as a product milestone unless no honest visible local capability remains.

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

## Required Working Method

- Work directly on `main`. Do not create a PR or feature branch.
- Never trigger GitHub Code Review automatically.
- Use multiple scoped subagents for every nontrivial mission.
- Assign the strongest available reasoning/coding model to architecture, security, account isolation, concurrency, and difficult debugging.
- Assign balanced implementation models to bounded UI, API, and test work.
- Assign smaller/faster models to repository mapping, routine docs, static checks, and narrow review.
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
