# Production Ship Log

## Current Status Supersedes Early Planning Notes

As of 2026-06-01, the early 2026-05-26 blockers below are historical. Separate clean PHI production Render resources exist for the web sync stack, and the public custom domains now route to those PHI production services:

- Web: `https://www.cliniccasemanager.app`
- API: `https://api.cliniccasemanager.app`
- PHI backend service: `clinic-case-manager-sync-backend-phi-production`
- PHI web service: `clinic-case-manager-web-phi-production`
- PHI database: `clinic-case-manager-sync-phi-production-db`

The clean PHI database start was verified with `total=0`, `active=0`, and `audit=0`; API health and web root returned HTTP `200`; live CSP `connect-src` is `'self' https://api.cliniccasemanager.app https://login.microsoftonline.com`; and sensitive log-pattern review passed. Do not enter PHI until owner GO, BAA/HIPAA/vendor posture, pilot scope, backup/log ownership, final production preflight, and final interactive OIDC smoke are recorded.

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

## Historical Validation Not Performed Yet

- Local `xcodegen`, `xcodebuild test`, and iOS simulator build were not run on this Windows environment because `swift`, `xcodegen`, and `xcodebuild` are not installed.
- At the time of this historical entry, production backend/web deployment had not been attempted because required production sync inputs were missing or unconfirmed. This is superseded by the 2026-06-01 clean PHI production cutover note above.

## Historical Hard Blockers For Full Production Sync Ship

These were true for the 2026-05-26 planning state and are retained as historical context only. Current remaining gates are tracked in `docs/web-sync/phi-pilot-go-no-go.md`, `docs/web-sync/production-deployment-checklist.md`, and `docs/web-sync/production-readiness-audit.md`.

- Separate PHI production web/backend/database resources now exist, but owner GO is still required before PHI entry.
- Microsoft Entra OIDC is configured for the web stack, but final production role roster/MFA policy remains an owner signoff item.
- BAA/HIPAA-capable vendor posture remains a business/operations gate.
- Production backup/log ownership and rollback owner must be named before PHI pilot.
- iPhone sync is technically available behind gates, but must remain off for real clinic data until separately approved for the clean PHI production backend/account.

## Historical Safety Status

- The iPhone app remains local-first.
- Live web/backend production resources now exist, but no PHI fixture or real clinic data should be added until owner GO.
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
