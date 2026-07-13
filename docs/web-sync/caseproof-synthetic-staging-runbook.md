# CaseProof Synthetic Staging Runbook

Updated: 2026-07-13

Status: repeatable local and GitHub Actions staging for synthetic data only. This is not hosted staging, PHI readiness, production approval, or real lab exchange.

## Current Mission Evidence

The published hosted-synthetic preparation baseline is `5eecc39abe1e129ade2e6d30f78be21b28544e8b`; exact-SHA Web Sync CI run `29268471501` passed all six jobs. It created no vendor resource and left the hosted target list empty and all hosted ingress deny-all. The CURRENT candidate adds one exact synthetic manual-review lab entry per trial workspace and proves its account isolation, private/no-store read-only display, closed HTTP write methods, reset access removal, distinct-workspace retirement accounting, and backup fingerprint. Local proof passed the full backend/web suites and builds plus the exact stack; treat it as published only after the containing `main` commit's exact-SHA Web Sync CI is green. Neither baseline is production/PHI approval or real lab exchange.

## What This Runs

`docker-compose.web-sync.synthetic-staging.yml` starts one isolated stack named `ccm-caseproof-synthetic-staging`:

- Postgres with the exact `caseproof_synthetic_staging` service/user/database identity and a dedicated synthetic-only volume;
- the compiled sync backend on loopback-only `http://localhost:8789`;
- the production web build on loopback-only `http://localhost:5174`;
- the built-in synthetic OIDC provider with PKCE and exact `amr=mfa` enforcement;
- CaseProof accounts, the synthetic trial-workspace runtime, and one actor-scoped synthetic manual-review lab entry per workspace;
- migrations and synthetic seed data.

The backend refuses the master flag if its database, OIDC, audience, client, redirect, JWKS, or web origin differs from this exact local stack identity. The stack explicitly disables iPhone imports/sync, lab work-log imports/sync, synced patient/task/asset surfaces, backend export, external CaseProof exchange, AI extraction, and production behavior.

Lifecycle subprocesses are bounded to ten minutes, their combined forwarded output is capped at 512 KiB, and each post-start health request plus body read is bounded to five seconds. A failed or unhealthy `up`/`reset` attempts the exact scoped `down --volumes --remove-orphans` cleanup before returning, and CI still retains its always-on teardown.

## Prerequisites

- Docker Desktop or another Docker engine with Compose v2.
- Ports `5174` and `8789` available.
- No real patient, clinic, doctor, lab, image, attachment, OCR, token, or credential data.

## Start

From the repository root in PowerShell:

```powershell
$env:CASEPROOF_SYNTHETIC_STAGING_LABEL = "ccm-caseproof-synthetic-staging"
node scripts/web-sync-caseproof-synthetic-staging.mjs config
node scripts/web-sync-caseproof-synthetic-staging.mjs up
```

Open `http://localhost:5174`. The sign-in flow must show the synthetic OIDC role chooser. Use only the synthetic viewer, operator, or admin choices.

Inside CaseProof or Settings, the runtime posture must report:

- `Synthetic staging`;
- `Synthetic-only`;
- `OIDC/MFA verified`;
- trial workspace reset available;
- sending, uploads, AI, and production closed.

## Runtime Monitor

Before any mutating synthetic smoke, run the metadata-only monitor:

```powershell
node scripts/web-sync-caseproof-runtime-monitor.mjs --exact-local
```

The monitor obtains a synthetic viewer OIDC token, makes GET-only application checks, and requires exact synthetic-only runtime posture. `CONTINUE` means the five monitor checks passed for this isolated run. `KILL` means stop new trial activity and follow the support/rollback boundary in `docs/web-sync/caseproof-runtime-monitoring-and-kill-criteria.md`; the monitor itself does not change flags, stop services, reset data, roll back, alert, notify, or approve resume.

## Controlled-Pilot Rehearsal

With the exact stack running, execute the synthetic controlled-pilot gate:

```powershell
node scripts/web-sync-caseproof-controlled-pilot-rehearsal.mjs
```

The runner first verifies the exact running service set, Compose-resolved container, labels, named volume, pinned Postgres image digest, database, and user. It then creates only the fixed `caseproof_synthetic_upgrade_rehearsal` database inside that isolated container. It:

- applies migrations 001-017 and proves no CaseProof tables exist in that baseline;
- applies the current CaseProof-era migrations and verifies the exact empty CaseProof tables plus fixed catalog fingerprints for column types/nullability/defaults, constraint definitions, index definitions, the migration-021 altered column, and table ownership;
- replays every migration to prove the upgrade remains idempotent;
- injects a failed migration transaction, requires the exact deliberate PostgreSQL error marker, and proves neither its marker table nor schema damage survives;
- removes the temporary database in its finalizer;
- injects deterministic in-process backend-health, viewer-auth, and runtime-posture responses and requires their exact fixed `KILL` reasons;
- runs the healthy exact-local monitor last and requires `CONTINUE`.

The real migration runner executes every ordered SQL file in its own transaction and issues `ROLLBACK` before stopping on failure. The rehearsal uses the same per-file transaction boundary. Five checks use the live isolated database, three checks inject bounded monitor responses without mutating the stack, and the final monitor uses the live web/backend/OIDC path.

The result remains `BLOCKED` after all nine checks pass because hosted synthetic staging, named support ownership, and production/PHI owner approval are external gates. The command never targets another Compose project, service, volume, user, or database; emits no URL, token, identity, row, payload, or raw log; and does not deploy, enable production, enter PHI, send, upload, exchange, or call AI.

## Smoke

```powershell
node scripts/web-sync-caseproof-synthetic-staging.mjs smoke
```

The smoke runner produces minimized pass/fail labels only. It does not print access tokens, URLs, actor/workspace/case identifiers, patient identifiers, or raw payloads. It proves:

- backend health and production web load;
- OIDC authorization-code PKCE for viewer, operator, and admin;
- exact MFA enforcement reflected by the authenticated runtime posture;
- seeded records are synthetic-only;
- viewer case/workspace write denial;
- operator create/update, stale-write conflict, and no archive permission;
- metadata-only audit output;
- admin archive cleanup;
- actor-isolated trial workspace creation;
- exactly one minimized `Synthetic Review Lab` entry per active workspace, manual packet preview allowed and seamless exchange unavailable;
- owner/participant shared-workspace reads, independent-admin lab isolation, detail parity, and client account-query spoof resistance;
- private/no-store cache isolation and live POST/PUT/PATCH/DELETE 404s for both lab-directory paths, followed by an unchanged GET;
- persisted four-step onboarding;
- GET-only closed invite preview;
- cross-actor workspace read and reset isolation;
- actor-scoped workspace reset and fail-closed lab-directory reads after reset.

## Browser Rehearsal

With the exact stack still running, install the locked web dependencies and managed Chromium, then exercise the real production-built UI:

```powershell
cd web
npm ci
npx playwright install chromium
npm run smoke:caseproof-synthetic-staging
cd ..
```

The standalone direct Playwright runner reuses the exact staging identity validation and allows browser requests only to `http://localhost:5174` and `http://localhost:8789`. It uses real synthetic OIDC/MFA and proves:

- a 1440px operator journey where the always-visible first CaseProof action creates the actor-scoped workspace, Settings shows exactly one `Synthetic Review Lab` with manual-only/no-seamless posture and no action controls, and the first action then remains the single continuation across onboarding, packet review, Report-Back, saved follow-up, the session-only evaluation, and completed Trial Readout, plus reset, persisted reload, Staging And Pilot Review, Gates/Setup, Next Safe Action, and the closed internal invite preview;
- a 320px operator journey through the actor-scoped workbench, locked report-back prerequisites, persisted reload, fail-closed malformed-summary handling, and no horizontal overflow;
- a 320px same-actor viewer journey through the same all-clear first-visible continuation with workspace writes absent, report-back read-only, onboarding controls disabled, the legacy local demo absent from the primary action, and no horizontal overflow;
- unchanged URL, history, local storage, and session storage plus zero non-read requests for every navigation-only runtime continuation;
- no unexpected app console error, page error, HTTP 5xx response, or request outside the isolated loopback stack.

Chromium's own fixed resource-console line for expected local 4xx capability probes is ignored; relevant API behavior remains covered by the journey assertions and API smoke. The runner is headless, has no retry, emits fixed sanitized PASS/FAIL labels, and creates no screenshots, traces, videos, reports, or token-bearing artifacts. The production build deliberately keeps guided-demo progress session-only; only the separately gated canonical onboarding progress is expected to survive reload.

## Backup And Rollback

Run the smoke first so the isolated database contains synthetic CaseProof account, membership, onboarding, case, and metadata-only audit evidence. Then execute the destructive rollback drill and smoke the restored runtime:

```powershell
node scripts/web-sync-caseproof-synthetic-staging.mjs smoke
node scripts/web-sync-caseproof-synthetic-staging.mjs rollback
node scripts/web-sync-caseproof-synthetic-staging.mjs smoke
```

The rollback runner refuses any stack whose Compose project, service labels, Postgres volume, database, user, URLs, or environment label differs from the exact isolated contract. It then:

- quiesces the web and backend writers;
- captures counts plus one-way schema/account/membership/lab-directory/onboarding/audit fingerprints;
- requires zero active synthetic lab entries after rehearsal reset, at least two retired exact fixtures, exact total-to-retired equality, and one distinct workspace per retired fixture;
- creates a custom-format candidate dump inside the synthetic Postgres container;
- verifies every current CaseProof table is present, then promotes the validated candidate over any older retained recovery dump;
- drops and recreates only `caseproof_synthetic_staging`;
- restores the dump and compares the minimized snapshot before restarting runtime services;
- attempts a second restore and repeats the metadata comparison if the first restore or comparison fails;
- restarts web/backend in every handled path and waits for backend health plus web readiness;
- removes the temporary in-container dump only after restored metadata and runtime recovery are both verified;
- preserves the dump inside the isolated Postgres container when restore equality or runtime recovery cannot be verified.

The runner never copies or uploads the dump, prints database URLs, identifiers, fingerprints, or raw rows, or touches another Compose project or volume. A full OIDC smoke after rollback proves the restored runtime is usable.

If the runner reports `rollback backup preserved for recovery`, do not run `rollback`, `reset`, or `down`; those commands can replace or remove the retained archive. A handled failure already attempts to restart the runtime. If the process was forcibly terminated before its finalizer ran, keep the exact isolated stack and use only the following recovery sequence:

```powershell
docker compose -p ccm-caseproof-synthetic-staging -f docker-compose.web-sync.synthetic-staging.yml stop caseproof-synthetic-staging-web caseproof-synthetic-staging-backend
docker compose -p ccm-caseproof-synthetic-staging -f docker-compose.web-sync.synthetic-staging.yml exec -T caseproof-synthetic-staging-postgres pg_restore --list /tmp/ccm-caseproof-synthetic-staging-rollback.dump
docker compose -p ccm-caseproof-synthetic-staging -f docker-compose.web-sync.synthetic-staging.yml exec -T caseproof-synthetic-staging-postgres psql -U caseproof_synthetic_staging -d postgres -v ON_ERROR_STOP=1 -c "SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = 'caseproof_synthetic_staging' AND pid <> pg_backend_pid();"
docker compose -p ccm-caseproof-synthetic-staging -f docker-compose.web-sync.synthetic-staging.yml exec -T caseproof-synthetic-staging-postgres psql -U caseproof_synthetic_staging -d postgres -v ON_ERROR_STOP=1 -c "DROP DATABASE IF EXISTS caseproof_synthetic_staging;"
docker compose -p ccm-caseproof-synthetic-staging -f docker-compose.web-sync.synthetic-staging.yml exec -T caseproof-synthetic-staging-postgres psql -U caseproof_synthetic_staging -d postgres -v ON_ERROR_STOP=1 -c "CREATE DATABASE caseproof_synthetic_staging OWNER caseproof_synthetic_staging;"
docker compose -p ccm-caseproof-synthetic-staging -f docker-compose.web-sync.synthetic-staging.yml exec -T caseproof-synthetic-staging-postgres pg_restore -U caseproof_synthetic_staging -d caseproof_synthetic_staging --no-owner --no-privileges --exit-on-error /tmp/ccm-caseproof-synthetic-staging-rollback.dump
docker compose -p ccm-caseproof-synthetic-staging -f docker-compose.web-sync.synthetic-staging.yml up --detach --no-build --wait caseproof-synthetic-staging-backend caseproof-synthetic-staging-web
node scripts/web-sync-caseproof-synthetic-staging.mjs smoke
```

Stop immediately if the archive listing fails. Because this stack is synthetic-only, the safe fallback is the scoped `reset` command after accepting loss of the retained synthetic state. Never adapt these recovery commands to another project, volume, database, user, or environment.

The retained-archive recovery sequence is for a local operator run only. GitHub Actions uses an ephemeral runner and always executes scoped teardown with volume removal, even after failure; CI intentionally destroys the in-container dump and never uploads it as an artifact. Diagnose CI from the sanitized rollback result and required nonempty log scans, then rerun the isolated job from a fresh stack.

## Reset

Reset destroys and recreates only the named synthetic staging project and its isolated volume:

```powershell
node scripts/web-sync-caseproof-synthetic-staging.mjs reset
node scripts/web-sync-caseproof-synthetic-staging.mjs smoke
```

Do not rename the Compose project or point the runners at another URL. The lifecycle and smoke validators reject mismatched labels, production-looking targets, and `NODE_ENV=production`.

## Stop

```powershell
node scripts/web-sync-caseproof-synthetic-staging.mjs down
Remove-Item Env:CASEPROOF_SYNTHETIC_STAGING_LABEL
```

`down` removes only the exact synthetic staging project, its orphaned containers, and its volume.

## CI Evidence

The `synthetic-staging` job in `.github/workflows/web-sync-ci.yml` runs config, start, startup log capture, the controlled-pilot migration and monitor-fault rehearsal, API smoke, the direct browser rehearsal, destructive backup/rollback, restored-runtime smoke, exercised pre-reset log capture, reset, reset smoke, fail-closed privacy-safe review of startup/activity/final logs, and always-on scoped teardown. Reset remains conditional after an earlier failure so a handled rollback failure can preserve its recovery archive long enough for diagnosis; scoped teardown still runs unconditionally. Its evidence is ephemeral GitHub Actions staging, not a durable hosted environment or recoverable backup store.

Published monitor proof: commit `1ed34820d6903e93bde220e6f2bf9e36b92e4d25`, exact-SHA Web Sync CI run `29211782666`. All six jobs passed, including monitor `CONTINUE`, browser rehearsal, destructive rollback, restored/reset smoke, privacy-safe log review, security scan, and teardown.

Published rollback proof: feature commit `aaaa621ac72b4c914319bca159299068eeba20a8`, exact-SHA Web Sync CI run `29208999361`. All six jobs passed, but this run predates the runtime-monitor step and does not prove it.

Published browser proof: feature commit `91a1126f5519ee9198e2c8c13a7e4fa19564b625`, exact-SHA Web Sync CI run `29210436553`. All six jobs passed, including browser rehearsal, destructive rollback, restored-runtime smoke, reset smoke, privacy-safe log review, and teardown. This run also predates the runtime-monitor step.

## Still Open For M3

- a separately authorized hosted synthetic staging deployment and hosted browser smoke (the local/ephemeral rehearsal does not replace it);
- authorized execution and recurring scheduling of the read-only monitor against that hosted environment;
- approved alert/log routing and named support/on-call, rollback, communications, evidence, and resume ownership;

Production and PHI flags remain off. A green local or CI smoke does not authorize production deployment, PHI entry, external sending, uploads, public links, real exchange, or real-case AI.
