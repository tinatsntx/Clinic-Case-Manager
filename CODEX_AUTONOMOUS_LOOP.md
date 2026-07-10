# Codex Autonomous Execution Contract

Updated: 2026-07-10

`MASTER_GOAL_PROMPT.md` Active Goal V2 is the authoritative execution prompt. `VISION.md` is the product compass. This file is a short operational index; it must not become another slice log.

## Mission

Ship complete user-workflow capabilities that move CCM/CaseProof through stable baseline, visible synthetic demo, trial workspace, synthetic staging, and controlled-pilot readiness. Do not confuse another panel, focus link, guard, or evidence-only commit with product progress.

## Operating Rules

- Work directly on `main` tracking `origin/main`; no PRs or feature branches unless Tina explicitly changes this rule.
- Preserve dirty work before reconciliation. Fetch before implementation and immediately before push. Merge moved `origin/main` deliberately, rerun affected checks, and never force-push or rewrite shared history.
- Use multiple scoped helper agents for substantial work, with one primary writer/pusher. Use smaller/faster models for routine work. Close helpers when done. Do not use GPT-5.3-Codex-Spark unless Tina explicitly asks.
- Prefer one coherent user story or milestone gate over tiny slices. Batch related source, tests, and concise status updates into few commits.
- Run focused tests while iterating and the full affected package tests/build before push. Run cross-stack tests/builds and Compose config for cross-stack changes. Use responsive browser proof for visible UI.
- Run `git diff --check` and changed-line secret/PHI scans before push. Never commit real identifiers, PHI, credentials, raw payloads, OCR dumps, case photos, or sensitive screenshots.
- Push only after local checks pass. Watch exact-SHA CI and repair failures. Do not trigger GitHub Code Review automatically.
- Keep current coordination to a short capsule. Historical entries are provenance. Do not create a standalone commit merely to record passing CI.

## Standing Authority

Proceed without owner approval for safe local, test, development, and synthetic-staging implementation, including production-fail-closed schemas, migrations, stores, read/write APIs, state machines, seed/reset tools, onboarding/checklist state, internal non-sending invite simulation, UI, tests, docs, and CI repair.

When a protected boundary blocks one route, record it and continue another safe mission instead of idling.

## Protected Boundaries

Explicit specific approval is required before:

- real PHI or real patient identifiers enter a new surface;
- production deployment, migration execution, or feature-flag enablement;
- automatic/external sending, real lab exchange, or public/no-login link issuance;
- upload or file/photo storage expansion;
- AI/model calls on real cases or clinical/diagnostic behavior;
- VA data sharing with external/non-VA accounts;
- paid, destructive, irreversible, or vendor-account actions.

## Completion

The autonomous mission is complete only when all non-protected work through controlled-pilot readiness is implemented and evidenced, and every remaining action is solely a protected owner/production/PHI gate. Passive mockups and closed controls alone do not satisfy completion.

The active milestone, acceptance criteria, and immediate mission live in `MASTER_GOAL_PROMPT.md` Active Goal V2 and `docs/vision-goal-loop-status.md`.
