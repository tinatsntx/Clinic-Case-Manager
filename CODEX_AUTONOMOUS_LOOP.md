# Codex Autonomous Loop Handoff

Generated: 2026-06-08

This file is the operating prompt for Codex. `VISION.md` is the product compass. `CHATGPT_CODEX_HANDOFF.md` is the state log. Codex must use all three.

## Mission

Do not stop after one commit. Keep looping through `VISION.md` until every goal is complete or a hard blocker is recorded.

## Mainline Rule

Work directly on `main` tracking `origin/main`. Pull latest `origin/main` before each slice. Commit finished work and push to `origin/main`. Do not use feature branches or PRs unless a hard repository rule blocks direct main work; if blocked, report the exact blocker.

## Multi-Agent Rule

Use multiple agents where useful: planner, implementer, reviewer, tester, security/privacy reviewer, and docs/handoff updater. Only one writer commits at a time.

## Standing Codex Operating Preferences

- Do not use GPT-5.3-Codex-Spark unless Tina explicitly asks for Spark.
- Use the standard Codex model for implementation work.
- Use smaller/faster models for routine edits.
- Run local tests before any push.
- Do not trigger GitHub Code Review automatically.
- Batch related changes into fewer commits by default; split only when review clarity or safety requires it.

## Required Goal Backlog

Before feature work, create or update `docs/vision-goal-loop-status.md`. It must list every goal from `VISION.md`, current status, blocker, next smallest safe slice, tests needed, and parity status for web/iOS/phone browser.

After every commit, update `docs/vision-goal-loop-status.md` and `CHATGPT_CODEX_HANDOFF.md`. The next slice must come from the highest-priority incomplete or blocked-by-owner goal in the backlog.

## Required Repeat Loop

- Goal: Continue until all vision goals are complete or blocked.
- Loop: Read vision -> update backlog -> pick top unmet goal -> implement slice -> test -> commit/push -> update handoff/backlog -> start next slice.
- Can say no: failed tests, unsafe PHI path, unclear owner decision, missing credential/device/vendor action, direct-main block, or no safe next slice.

## After Every Pushed Commit

Report:

- Commit SHA.
- Files changed.
- Tests and checks run.
- Skipped checks with reason.
- Whether web/iOS/phone-browser parity changed.
- The next unmet `VISION.md` goal.
- The next smallest safe slice Codex is starting.

Then continue the loop. Do not treat the report as completion unless all goals are complete or a hard blocker prevents every safe next slice.

If the Codex product forces the session to stop after one slice, end with `NEXT LOOP PROMPT:` followed by the exact prompt needed to restart from `VISION.md`, `CODEX_AUTONOMOUS_LOOP.md`, and `docs/vision-goal-loop-status.md`.

## Goal And Loop Length Rule

Every `Goal` and `Loop` line must stay under 400 characters.

## Current Priority Order

1. Make Codex loop continuously from `VISION.md` instead of stopping after one shipped slice.
2. Create and maintain `docs/vision-goal-loop-status.md` as the live scoreboard for all vision goals.
3. Make the web app mobile/PWA-ready and close every owner-approved iOS capability gap.
4. Keep web/iPhone CDL workflow parity moving in small safe slices.
5. Keep clean PHI production separate from rehearsal/synthetic systems.
6. Finish pilot-safe iPhone/web sync UX only behind explicit gates.
7. Improve doctor, report, receive, rework, lab, and leadership workflows before broad new modules.

## Stop Conditions

Stop only for a hard blocker that needs the owner: credential/device/vendor access, PHI/compliance approval, payment, destructive action approval, direct-main write block, or an unsafe change that has no safe reduced slice.
