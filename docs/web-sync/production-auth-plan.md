# Production Web Sync Auth Plan

This plan documents the production authentication and role-mapping decisions required before the web sync stack may process real clinic PHI. It is intentionally docs-first. No production PHI authentication is implemented by this document.

Synthetic staging and real PHI production remain separate environments. Synthetic staging can continue to use the existing bridge controls for smoke testing only.

## Current Auth State

- Local development auth uses `X-Dev-User` and `X-Dev-Role` only when `DEV_AUTH_ENABLED=true`.
- Production mode refuses `DEV_AUTH_ENABLED=true`.
- Production shared-token mode requires `SYNC_API_TOKEN` and ignores browser-controlled `X-User-Role` and `X-User-Id` headers.
- Production shared-token mode assigns identity from server-side settings: `SYNC_API_ROLE` and `SYNC_API_ACTOR_ID`.
- `SYNC_API_ROLE` defaults to `viewer`, which is the least privileged role.
- Runtime config now supports `AUTH_MODE=token` for the existing synthetic staging/service bridge and `AUTH_MODE=oidc` for verified OIDC/JWT staff authentication.
- OIDC mode validates issuer, audience, expiration, signature through JWKS, and app role claims before setting `request.actor`.
- The backend exposes `GET /v1/me` so the web app can use backend-confirmed actor ID, email, role, and auth mode.
- The current shared-token mode is a staging and service bridge. It is not final per-staff authentication for PHI.
- The web app keeps token-mode login for synthetic staging and adds OIDC redirect/callback handling for staff auth.
- OIDC access tokens are stored in browser session storage, not local storage.

## Production Auth Requirements

Before the web sync stack can be used with real clinic PHI, production auth must provide:

- MFA for staff access.
- Per-staff identity, not shared staff tokens.
- Backend-enforced roles for every PHI-bearing route.
- Staff onboarding and offboarding procedures with an explicit access approver.
- Audit actor IDs that map to a real staff user ID or a trusted gateway subject.
- No shared admin tokens for routine use.
- No client-controlled roles, user IDs, or identity headers.
- No PHI access until hosting, database, auth, logging, backup, and connected processors have owner-confirmed BAA/HIPAA posture.
- Session timeout, logout, and emergency access removal procedures.

## Recommended Options

### Option A: Trusted Access Gateway

Place a trusted access gateway in front of the web app and backend. The gateway performs staff authentication, MFA, session management, and role assignment before requests reach the backend.

Required properties:

- The gateway must strip all inbound identity and role headers from the public internet.
- The gateway must inject verified identity claims only after successful auth.
- The backend must accept gateway identity only when a separate trusted assertion is present.
- The trusted assertion must be configured as a server secret and never exposed to browsers.
- The backend must map verified gateway subjects to internal roles.

Benefits:

- Can centralize MFA, session rules, and access reviews.
- Can keep the backend on a smaller trusted network surface.
- Can work well with Render/private networking if the gateway is the only public entry point.

Risks and work required:

- Header trust is dangerous unless the proxy strips external headers and proves the assertion.
- Tests must prove untrusted identity headers are rejected.
- Owner must approve the gateway vendor and BAA/HIPAA posture.

### Option B: Identity Provider With Backend JWT Validation

Use an identity provider that issues OIDC/JWT tokens. The web app signs staff in through the provider, then the backend validates access tokens directly.

Required properties:

- The backend validates issuer, audience, signature, expiration, and token use.
- Roles are derived from trusted claims or a backend role table, not from browser input.
- MFA and staff lifecycle are enforced by the identity provider.
- Token validation uses cached provider keys with safe rotation behavior.

Current implementation:

- Backend OIDC/JWT validation is implemented in vendor-neutral form with `AUTH_MODE=oidc`.
- The web app supports OIDC redirect login, callback handling, logout, session-expiration handling, and `/v1/me` role confirmation.
- Provider-specific tenant configuration, staff onboarding, and BAA/HIPAA confirmation are still owner-controlled production setup tasks.

Benefits:

- Clear per-staff audit identity.
- Direct backend enforcement without trusting browser-provided role headers.
- Good fit for future mobile sync when the iPhone app needs per-user auth.

Risks and work required:

- Requires identity provider configuration, role mapping, and test fixtures.
- Requires frontend redirect/session work and backend token verification tests.
- Owner must approve vendor BAA/HIPAA posture and MFA rules.

### Option C: Render Private Network Plus Gateway

Keep the backend reachable only through a trusted gateway or private network path, with the web app using a controlled public entry point.

Required properties:

- Public traffic cannot call the backend directly unless authenticated and authorized.
- CORS is locked to the production web origin.
- Gateway or identity provider still supplies verified per-staff identity.
- The backend still enforces roles server-side.

Benefits:

- Reduces backend exposure.
- Fits a staged rollout where synthetic staging remains separate from PHI production.

Risks and work required:

- Private networking does not replace authentication.
- Misconfigured CORS or direct service exposure can bypass the intended path.
- Owner must confirm Render plan, network topology, backup posture, and BAA/HIPAA requirements.

### Why Shared Token Mode Is Staging-Only

The existing `SYNC_API_TOKEN` bridge is useful for local development, synthetic staging, smoke tests, and service-to-service checks. It is not sufficient for production staff PHI access because:

- It does not identify individual staff members.
- It cannot support reliable staff offboarding without rotating shared secrets.
- It encourages browser token storage.
- A shared admin token would make audit ownership unclear.
- It does not provide MFA or staff session governance by itself.

For production PHI, `SYNC_API_TOKEN` should remain limited to synthetic staging or narrowly scoped service use. Routine staff access must use a trusted gateway or identity provider.

## Role Model

### Viewer

Can:

- View dashboard metrics.
- List CDL cases.
- Open case details.
- View sync freshness and non-sensitive audit summaries.

Cannot:

- Create, edit, archive, export, or bulk change cases.
- Access raw OCR, notes, attachments, photos, backup files, or hidden diagnostic payloads.

### Operator

Can:

- Do everything a viewer can do.
- Create synthetic or approved production cases when production auth is complete.
- Edit operational fields through conflict-safe backend writes.
- Trigger allowed read-only or write-safe sync actions when they exist.

Cannot:

- Soft delete/archive cases.
- Change roles or staff access.
- Bypass conflicts.
- Access raw OCR, notes, photos, or attachments unless a later approved PHI scope explicitly allows it.

### Admin

Can:

- Do everything an operator can do.
- Soft delete/archive records.
- Manage operational configuration allowed by the production runbook.
- Review audit and access reports.
- Approve temporary elevated smoke-test access in isolated synthetic environments.

Should require admin:

- Archive/soft delete.
- Role assignment or staff access changes, if managed inside the app later.
- CORS or auth configuration changes.
- Database migration approval.
- Backup/restore approval.
- Production rollout and rollback approval.

### Unavailable Until iPhone Sync Is Built

The following should remain unavailable for production workflow use until a separate disabled-by-default iPhone sync PR is designed, tested, and approved:

- Any automatic iPhone-to-backend sync.
- Any backend-to-iPhone writeback.
- Conflict resolution that can overwrite local iPhone data.
- Bulk import from web into the iPhone data set.
- Permanent delete.
- Raw OCR, notes, attachments, photos, backups, or report document sync.
- Any workflow that requires SwiftData migration or `ModelContainer` changes.

## Backend Changes Needed Later

The backend now has the first vendor-neutral OIDC runtime path. A later production setup PR should connect it to the owner-selected provider and finalize any provider-specific claims.

Remaining backend changes:

- Preserve `SYNC_API_TOKEN` only for synthetic staging or narrowly scoped service use, not staff PHI access.
- Keep `SYNC_API_ROLE` least-privilege by default.
- Configure the approved production identity provider issuer, audience, JWKS URL, role claim, and optional MFA claim. If an MFA claim is configured, also configure the exact required MFA value.
- Add any provider-specific staff/role mapping if the chosen provider does not emit `viewer`, `operator`, or `admin` directly.
- Add tests proving offboarded or inactive users cannot access PHI-bearing endpoints.
- Add provider-specific tests for MFA claims if the provider exposes them.
- Keep audit logs limited to actor, role, record ID, source client, timestamp, action, and changed field names.

## Web Changes Needed Later

The web app now has token and OIDC auth modes. A later production setup PR should connect OIDC mode to the owner-selected identity provider.

Remaining web changes:

- Set `VITE_AUTH_MODE=oidc` and provider-specific OIDC environment values in production.
- Confirm the provider logout behavior expected by the owner.
- Add unauthorized and insufficient-role screens.
- Keep dev auth clearly labeled and unavailable in production.
- Avoid logging tokens, identity claims, patient identifiers, notes, OCR, attachments, or raw API payloads to the browser console.

## Production Blockers

Production PHI remains blocked until all of these are complete:

- BAA/HIPAA confirmation for hosting, database, auth, logs, backups, and connected processors.
- Owner-approved identity provider or trusted gateway.
- MFA policy and staff lifecycle procedure.
- Backend role mapping implemented and tested.
- Web production session flow implemented and tested.
- Log redaction review.
- Database backup and restore test.
- Production database migration rehearsal and rollback plan.
- Owner signoff on web-visible patient identifiers and operational fields.
- Synthetic production smoke test before PHI entry.
- No iPhone sync until a separate disabled-by-default iOS sync PR is implemented and validated.

## Owner Decision Checklist

Before implementation, the owner should decide:

- Which identity provider or trusted gateway will be used?
- Which vendor accounts and plans have BAA/HIPAA-capable coverage?
- Who receives `viewer`, `operator`, and `admin` access?
- What MFA requirements apply to every staff role?
- Who can approve access changes?
- How quickly must offboarding remove access?
- What audit retention period is required?
- Who reviews audit logs, and how often?
- What is the emergency access process?
- What is the emergency offboarding process?
- Which fields may be shown in the web app before iPhone sync exists?
- Who approves the first PHI pilot after synthetic smoke passes?
