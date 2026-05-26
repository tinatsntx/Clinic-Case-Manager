# Production Ship Log

Date: 2026-05-26
Branch: `codex/production-web-sync-ship`

## Completed

- Merged PR #23, `ci: add iOS unit test workflow for pull requests`.
  - Merge commit: `346df53f4fdd843ff000655231d93ee1c7093a42`
  - Validation: GitHub Actions `iOS Tests` passed on run `26454842592`.
- Merged PR #22, `test: add CDL case sync DTO mapping coverage`.
  - Merge commit: `49b0788f96ece71da6ab2ba8340e5c297290e329`
  - Validation: GitHub Actions `iOS Tests` passed on run `26455712972`.
- Re-read current iOS architecture, sync planning docs, build workflows, `CDLCaseLog`, app launch, backup/restore, audit services, Sheets webhook, AI proxy client, existing tests, and the `ai-proxy/` implementation.
- Re-audited user-configured outbound URL handling before adding any sync endpoint.
- Added shared outbound URL validation for webhook/proxy style clients:
  - Requires HTTPS for production webhook traffic.
  - Allows HTTP only for local AI proxy development hosts.
  - Blocks embedded URL credentials.
  - Blocks localhost aliases, `.local`, loopback, link-local, private, carrier-grade NAT, documentation, benchmark, multicast, reserved, unspecified, and metadata-service-style literal IP destinations.
  - Handles IPv4 decimal, dotted, octal, hex, single-integer, IPv6, and IPv4-mapped IPv6 forms.
  - Blocks redirects to disallowed destinations before credentials are reused on the redirected request.
- Added unit tests for outbound URL validation using synthetic/non-PHI values only.

## Validation Performed

- `git diff --check`
- `npm test` in `ai-proxy/` passed locally on Windows: 15 tests passed.
- GitHub Actions `iOS Tests` passed for merged PR #23 and PR #22 before this production branch.

## Validation Not Performed Yet

- Local `xcodegen`, `xcodebuild test`, and iOS simulator build were not run on this Windows environment because `swift`, `xcodegen`, and `xcodebuild` are not installed.
- Production backend/web deployment was not attempted because required production sync inputs are missing or unconfirmed.

## Current Hard Blockers For Full Production Sync Ship

- No production sync database URL or managed Postgres-equivalent service is configured for this repo/environment.
- No production sync API signing secret/JWT secret is configured.
- No identity provider/OIDC tenant, client ID, role mapping, or MFA policy is configured.
- No GitHub repository secrets/variables are currently present for sync backend/web deployment.
- No BAA/HIPAA-capable vendor confirmation is present in the repo for hosting, database, logging/observability, object storage, auth, or production AI/data processors.
- No owner-approved production sync endpoint allowlist exists.
- No tested backup/restore gate has been run for sync metadata or any two-way sync behavior.

## Safety Status

- The iPhone app remains local-first.
- No live sync endpoint, backend, web app, production database URL, production token, or PHI fixture has been added.
- No SwiftData schema or `ModelContainer` registration changes have been made on this branch.
- Sync writes and two-way editing remain blocked until auth, authorization, audit, conflict handling, backup/restore, rollback, and BAA/vendor gates are proven.

## Operational Web App Push

Date: 2026-05-26
Branch: `codex/operational-web-app`

Implemented scope:

- Add `sync-backend/` Node/TypeScript API with Postgres persistence, synthetic seed data, role enforcement, audit metadata, soft deletes, and sync conflict handling.
- Add `web/` React/Vite Chrome app with dashboard, case list/detail, create/edit, archive controls, conflict display, and backend-unavailable state.
- Add `docker-compose.web-sync.yml` for local Postgres/backend/web.
- Add Render deployment template under `deploy/render/` without altering the existing AI proxy `render.yaml`.
- Do not modify iPhone runtime behavior or SwiftData schema in this PR.
