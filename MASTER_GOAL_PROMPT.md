# CCM Master Goal Prompt

Updated: 2026-06-10. This is the single document to start or restart the autonomous loop for Clinic Case Manager. It supersedes `CODEX_AUTONOMOUS_HANDOFF_V2.md` and works for any implementation agent (Claude, Codex, or other).

## The Goal (paste this to start the loop)

```
/goal Run the autonomous loop from MASTER_GOAL_PROMPT.md on origin/main.
TOP GOAL: full iPhone-app parity in the phone-browser web app — Tina must be
able to do EVERYTHING the iPhone app can do from Chrome on a phone if the
iPhone app is unavailable or she moves to Android. That means both workflow
parity (screens/actions) AND data continuity (records that today live only on
the iPhone must reach the synced backend through gated contracts).
Until every ladder item in docs/vision-goal-loop-status.md is complete or
hard-blocked: pick the top unmet safe slice, implement, test, commit, push to
origin/main, update the backlog and handoff, then immediately start the next
slice. Never stop after one slice.
```

## Required Reading Before Work (in order)

1. `MASTER_GOAL_PROMPT.md` (this file) — operating rules.
2. `VISION.md` — product compass; priority theme 1 is the owner parity directive.
3. `docs/vision-goal-loop-status.md` — live backlog; the **iOS Capability Parity Ladder** section is the authoritative work queue; the **Next Slice** section says where the last agent stopped.
4. `CHATGPT_CODEX_HANDOFF.md` — implementation audit trail; read the most recent dated entries.

## Why This Goal (owner context)

- Tina runs clinic dental-lab case tracking on the iPhone app today; the web app is the insurance policy. A patient once drove in from Oklahoma for a case that was not ready — the late-CDL follow-up workflow exists to prevent that, and it must work from a phone browser too.
- The deepest risk is not missing screens: **only CDL cases and dashboard snapshot counts sync today.** Patients, tasks, equipment, row-level lab work, photos, and doctor contact emails live iPhone-only; if the iPhone died they would be recoverable only from `.ccmbackup` backups. Closing those data gaps (contract-first, flag-gated) is what makes the web a true fallback.

## Loop Mechanics

Each cycle: read the ladder -> pick the highest-value unmet **owner-independent** slice (smallest safe step) -> implement -> test locally -> commit -> guarded push to `origin/main` -> update `docs/vision-goal-loop-status.md` and `CHATGPT_CODEX_HANDOFF.md` with metadata-only proof -> name the next slice -> continue. A passing slice is not completion; keep looping.

After every pushed slice report: commit SHA, files changed, tests/checks run (with counts and CI run IDs), skipped checks with reasons, parity impact, and the next slice now starting.

## Mainline and Writer Rules

- Work directly on `main` tracking `origin/main`. No feature branches, no PRs.
- **Guarded pushes are mandatory:** `git fetch origin` immediately before every push; if `origin/main` moved from the commit you built on, stop and reconcile — another agent may be writing.
- One writer at a time. The owner's primary checkout is `C:\Users\mstin\code\Clinic-Case-Manager` (may be detached on the main tip); legacy Codex worktrees under `C:\Users\mstin\.codex\worktrees\` must be left alone.

## Verification Matrix

- **Web:** `cd web && npm test` and `npm run build` locally; Web Sync CI proves it hosted.
- **Backend:** `cd sync-backend && npm test` and `npm run build` locally; Web Sync CI hosted.
- **iOS/Swift:** cannot compile on this Windows host. Push, then prove via GitHub Actions `iOS Tests` + `Build iOS IPA (unsigned)` and record run IDs. Write Swift conservatively (explicit types in closures/reduce; this repo has shipped compile breaks from inference before).
- CI workflows are path-filtered: web/backend-only pushes trigger Web Sync CI; Swift pushes trigger the iOS workflows; docs-only pushes trigger nothing.
- Established perf pattern for Swift: never call per-row turnaround/overdue helpers with `comparisonRows:` in loops — build one `CDLTurnaroundPolicyService.evaluationContext(comparisonRows:)` per render/report (see commits `82fd81d`, `57e345e`, `c8b12aa`, `a7b2c93`, `ab2a7e0`).
- Clinic timezone for any backend/report date math: `America/Chicago` (`DEFAULT_CLINIC_TIME_ZONE` in `sync-backend/src/reporting/businessDays.ts`).

## Safety Rules (non-negotiable)

- Never write PHI, patient identifiers, case photos, OCR dumps, notes, raw payloads, screenshots with sensitive data, credentials, tokens, JWTs, credentialed URLs, or real account identifiers into commits, docs, tests, or messages. Synthetic data only (`SYNTHETIC, S0000` style).
- Scan added lines for secret patterns before every commit; run `git diff --check`.
- Metadata-only proof: route names, test names/counts, commit SHAs, CI run IDs, deploy IDs, HTTP codes, PASS/FAIL.
- New risky surfaces ship disabled-by-default behind env flags, return 404 until enabled, and get added to BOTH `scripts/web-sync-production-preflight.mjs` and `scripts/web-sync-phi-production-gate.mjs` as required-false, with covering tests (precedents: `LAB_WORKLOG_*`, `EXECUTIVE_REPORT_API_ENABLED`).

## Owner Gates (require Tina's explicit approval each time)

- Enabling any feature flag in production (e.g. `EXECUTIVE_REPORT_API_ENABLED`, lab write flags).
- Backend production deploys (the backend does NOT auto-deploy).
- Automatic email sending of any kind (mailto drafts the user confirms are fine).
- Real-PHI actions, schema changes that store new PHI categories, destructive/paid actions.
- Physical-device proof sessions (agent cannot do these).
- Web static-site deploys: Tina has approved these during active sessions; treat a fresh session as needing a fresh approval unless she says otherwise.

## Render Access (deploys)

- `RENDER_API_KEY` is set in the local environment; use the REST API (`https://api.render.com/v1/...`); no CLI installed. Never print the key.
- Workspace "My Workspace" also contains unrelated projects (Verami, otdzen, duet) — never touch them.
- CCM services: `clinic-case-manager-web-phi-production` (static site, www.cliniccasemanager.app), `clinic-case-manager-sync-backend-phi-production` (api.cliniccasemanager.app), `clinic-case-manager-ai-proxy`, `clinic-case-manager-sync-phi-production-db`.
- Web deploy procedure: wait for Web Sync CI green on the pushed SHA -> `POST /v1/services/{id}/deploys` -> poll to `live` -> verify web root 200 + new bundle contains the expected feature strings -> record deploy ID/bundle/checks in the backlog doc.

## The Work Queue

The **iOS Capability Parity Ladder** in `docs/vision-goal-loop-status.md` is the authoritative, ordered gap list (12 items: mailto dispatch DONE 2026-06-10; conflict review UI; row-level lab; patients/tasks/equipment sync contracts; barcode receive; photo import; walkover batch; backup export; offline writes; settings/contact parity). Update item statuses in place as slices land. Data-continuity items (3-6) follow the contract-first ladder: docs+validation contract -> schema-only migration -> gated routes -> read-only web UI -> gated writes, mirroring `docs/in-house-lab-runtime-plan.md`.

## Stop Conditions

Stop only when every remaining ladder item is blocked by: owner decision, PHI/compliance approval, physical-device access, credential access, paid/destructive approval, or a direct-main push block. If stopping, update both state docs, then end the report with `NEXT LOOP PROMPT:` followed by the exact restart prompt (point it at this file).
