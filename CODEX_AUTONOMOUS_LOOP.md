# Codex Autonomous Loop Handoff

Generated: 2026-06-08

This file is the operating prompt for Codex. `VISION.md` is the product compass. `CHATGPT_CODEX_HANDOFF.md` is the state log. Codex must use all three.

## Mission

Do not stop after one commit. Keep looping through `VISION.md` until every goal is complete or a hard blocker is recorded.

## Mainline Rule

Work directly on `main` tracking `origin/main`. Pull latest `origin/main` before each slice. Commit finished work and push to `origin/main`. Do not use feature branches or PRs unless a hard repository rule blocks direct main work; if blocked, report the exact blocker.

## Multi-Agent Rule

Use multiple agents where useful: planner, implementer, reviewer, tester, security/privacy reviewer, and docs/handoff updater. Only one writer commits at a time.

## Required Repeat Loop

- Goal: Continue until all vision goals are complete or blocked.
- Loop: Read vision -> find unmet goal -> pick smallest safe slice -> implement -> test -> commit/push -> update handoff -> report next goal -> repeat.
- Can say no: failed tests, unsafe PHI path, unclear owner decision, missing credential/device/vendor action, direct-main block, or no safe next slice.

## After Every Pushed Commit

Report:

- Commit SHA.
- Files changed.
- Tests and checks run.
- Skipped checks with reason.
- Whether web/iOS/phone-browser parity changed.
- The next unmet `VISION.md` goal.
- The next smallest safe slice Codex will start.

## Goal And Loop Length Rule

Every `Goal` and `Loop` line must stay under 400 characters.

## Current Priority Order

1. Make Codex loop continuously from `VISION.md` instead of stopping after one shipped slice.
2. Make the web app mobile/PWA-ready and close every owner-approved iOS capability gap.
3. Keep web/iPhone CDL workflow parity moving in small safe slices.
4. Keep clean PHI production separate from rehearsal/synthetic systems.
5. Finish pilot-safe iPhone/web sync UX only behind explicit gates.
6. Improve doctor, report, receive, rework, lab, and leadership workflows before broad new modules.

## Stop Conditions

Stop only for a hard blocker that needs the owner: credential/device/vendor access, PHI/compliance approval, payment, destructive action approval, direct-main write block, or an unsafe change that has no safe reduced slice.
