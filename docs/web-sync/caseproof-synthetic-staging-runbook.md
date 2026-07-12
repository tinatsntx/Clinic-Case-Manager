# CaseProof Synthetic Staging Runbook

Updated: 2026-07-12

Status: repeatable local and GitHub Actions staging for synthetic data only. This is not hosted staging, PHI readiness, production approval, or real lab exchange.

## What This Runs

`docker-compose.web-sync.synthetic-staging.yml` starts one isolated stack named `ccm-caseproof-synthetic-staging`:

- Postgres with the exact `caseproof_synthetic_staging` service/user/database identity and a dedicated synthetic-only volume;
- the compiled sync backend on loopback-only `http://localhost:8789`;
- the production web build on loopback-only `http://localhost:5174`;
- the built-in synthetic OIDC provider with PKCE and exact `amr=mfa` enforcement;
- CaseProof accounts and the synthetic trial-workspace runtime;
- migrations and synthetic seed data.

The backend refuses the master flag if its database, OIDC, audience, client, redirect, JWKS, or web origin differs from this exact local stack identity. The stack explicitly disables iPhone imports/sync, lab work-log imports/sync, synced patient/task/asset surfaces, backend export, external CaseProof exchange, AI extraction, and production behavior.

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
- persisted four-step onboarding;
- GET-only closed invite preview;
- cross-actor workspace read and reset isolation;
- actor-scoped workspace reset.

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

The `synthetic-staging` job in `.github/workflows/web-sync-ci.yml` runs config, start, smoke, reset, smoke, privacy-safe log review, and teardown. Its evidence is ephemeral GitHub Actions staging, not a durable hosted environment.

## Still Open For M3

- a separately authorized hosted synthetic staging deployment and hosted browser smoke;
- monitoring and named support ownership for that hosted environment;
- an actual isolated backup/restore and rollback drill for current CaseProof tables.

Production and PHI flags remain off. A green local or CI smoke does not authorize production deployment, PHI entry, external sending, uploads, public links, real exchange, or real-case AI.
