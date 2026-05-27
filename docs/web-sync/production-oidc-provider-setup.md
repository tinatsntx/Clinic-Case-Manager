# Production OIDC Provider Setup

This guide is the provider-specific setup checklist for production-like web sync authentication. It does not approve PHI production use by itself. Before real clinic data is used, the owner must choose the final identity provider or access gateway, confirm BAA/HIPAA posture, run synthetic smoke tests, and sign off on the PHI pilot scope.

Use this guide after the production auth plan in `docs/web-sync/production-auth-plan.md` and before the PHI production preflight in `docs/web-sync/production-deployment-checklist.md`.

## Non-Negotiable Production Rules

- Create and test a staging app/client first.
- Create a separate production app/client for PHI production.
- Do not reuse synthetic staging clients, tokens, databases, or redirect URIs for PHI production.
- Do not use shared staff tokens for routine PHI access.
- Do not let browser-controlled headers set identity or role.
- Backend staff auth must use `AUTH_MODE=oidc`.
- Backend `SYNTHETIC_OIDC_IDP_ENABLED=false` is required for PHI production.
- Web staff auth must use `VITE_AUTH_MODE=oidc`.
- `ccm_role` or the chosen role claim must map only to `viewer`, `operator`, or `admin`.
- If `OIDC_MFA_CLAIM` is configured, `OIDC_REQUIRED_MFA_VALUE` is required and tokens must exactly match that value.

## Backend Configuration

Set these backend environment variables in the production secret/config manager. Do not commit real values.

```text
AUTH_MODE=oidc
DEV_AUTH_ENABLED=false
OIDC_ISSUER=<https issuer URL from the production IdP>
OIDC_AUDIENCE=<production API audience>
OIDC_JWKS_URL=<https JWKS URL from the production IdP>
OIDC_USER_ID_CLAIM=sub
OIDC_EMAIL_CLAIM=email
OIDC_ROLE_CLAIM=ccm_role
OIDC_MFA_CLAIM=<optional exact MFA assurance claim name>
OIDC_REQUIRED_MFA_VALUE=<required whenever OIDC_MFA_CLAIM is set>
CORS_ORIGIN=<https production web origin>
SYNTHETIC_OIDC_IDP_ENABLED=false
SEED_SYNTHETIC_DATA=false
```

Production backend startup must fail if required OIDC values are missing, if `DEV_AUTH_ENABLED=true`, or if `OIDC_MFA_CLAIM` is set without `OIDC_REQUIRED_MFA_VALUE`.

## Web Configuration

Set these web build/deploy variables in the production web service. Do not commit real values.

```text
VITE_AUTH_MODE=oidc
VITE_API_BASE_URL=<https production backend origin>
VITE_OIDC_AUTHORITY=<https production IdP authority>
VITE_OIDC_CLIENT_ID=<production SPA/client ID>
VITE_OIDC_REDIRECT_URI=<https production web origin>/auth/callback
VITE_OIDC_SCOPE=openid profile email
VITE_OIDC_AUDIENCE=<production API audience if the provider requires an audience parameter>
VITE_DEV_AUTH_ENABLED=false
```

The web app must call backend `/v1/me` after OIDC login and use the backend-confirmed actor ID and role for UI permissions. The browser must not decide `viewer`, `operator`, or `admin` by itself.

## Provider-Neutral Setup Steps

1. Create a staging OIDC application/client.
2. Configure the staging callback URL: `https://<staging-web-origin>/auth/callback`.
3. Configure the staging logout/return URL: `https://<staging-web-origin>/`.
4. Configure allowed web origins for the staging web origin only.
5. Configure an API audience for the sync backend.
6. Configure a role claim named `ccm_role`, or choose another claim name and set `OIDC_ROLE_CLAIM` to it.
7. Create staging test users or groups for `viewer`, `operator`, and `admin`.
8. Configure MFA policy for staging and decide whether a reliable token claim can prove MFA.
9. Verify the issuer URL, audience, and JWKS URL.
10. Verify token expiration and session timeout settings.
11. Smoke test staging with synthetic records only.
12. Repeat the setup with a separate production application/client.
13. Confirm BAA/HIPAA posture and owner signoff before any PHI pilot.

## Auth0 Example Mapping

Use Auth0 only after the owner confirms the tenant, plan, and BAA/HIPAA posture are appropriate for PHI.

Suggested setup:

- Application type: Single Page Application for the Chrome web app.
- API: create a custom API for the sync backend.
- Allowed Callback URLs: `https://<web-origin>/auth/callback`.
- Allowed Logout URLs: `https://<web-origin>/`.
- Allowed Web Origins: `https://<web-origin>`.
- Audience: the Auth0 API identifier, for example a non-secret URI value chosen for the sync backend.
- Role claim: emit `ccm_role` in the access token or map Auth0 roles/groups through an Auth0 Action.
- MFA: require MFA through Auth0 policy; use `OIDC_MFA_CLAIM` only if the emitted token claim is reliable and reviewed.

Environment mapping:

```text
OIDC_ISSUER=https://<tenant>.<region>.auth0.com/
OIDC_AUDIENCE=<Auth0 API identifier>
OIDC_JWKS_URL=https://<tenant>.<region>.auth0.com/.well-known/jwks.json
OIDC_ROLE_CLAIM=ccm_role
VITE_OIDC_AUTHORITY=https://<tenant>.<region>.auth0.com
VITE_OIDC_AUDIENCE=<Auth0 API identifier>
```

Validation notes:

- If Auth0 emits roles in a namespaced custom claim instead of `ccm_role`, set `OIDC_ROLE_CLAIM` to that exact claim name and update tests/docs before PHI use.
- Do not use a shared Auth0 admin account for routine staff access.
- Confirm disabled users cannot obtain a valid token.

## Okta Example Mapping

Use Okta only after the owner confirms the org, plan, and BAA/HIPAA posture are appropriate for PHI.

Suggested setup:

- Application integration: OIDC Single-Page Application.
- Sign-in redirect URI: `https://<web-origin>/auth/callback`.
- Sign-out redirect URI: `https://<web-origin>/`.
- Trusted origins: production web origin and staging web origin in separate apps.
- Authorization server: use a dedicated authorization server for the sync API.
- Audience: the API audience configured on that authorization server.
- Role claim: map Okta groups or app assignments to a claim named `ccm_role`.
- Groups: create or map groups for `viewer`, `operator`, and `admin`.
- MFA: require MFA by policy; configure `OIDC_MFA_CLAIM` only when the selected claim reliably proves the required method or assurance level.

Environment mapping:

```text
OIDC_ISSUER=https://<okta-domain>/oauth2/<authorization-server-id>
OIDC_AUDIENCE=<Okta authorization server audience>
OIDC_JWKS_URL=https://<okta-domain>/oauth2/<authorization-server-id>/v1/keys
OIDC_ROLE_CLAIM=ccm_role
VITE_OIDC_AUTHORITY=https://<okta-domain>/oauth2/<authorization-server-id>
VITE_OIDC_AUDIENCE=<Okta authorization server audience if needed>
```

Validation notes:

- Confirm the access token, not only the ID token, includes the `ccm_role` claim.
- Confirm group membership changes take effect within the owner-approved offboarding window.
- Confirm expired sessions require re-authentication.

## Microsoft Entra Example Mapping

Use Microsoft Entra only after the owner confirms tenant, licensing, Conditional Access, and BAA/HIPAA posture.

Suggested setup:

- App registration for the Chrome web app.
- Platform type: Single-page application.
- Redirect URI: `https://<web-origin>/auth/callback`.
- Front-channel logout URL or return URL: `https://<web-origin>/`.
- Expose an API or use an application ID URI as the sync API audience.
- Request the exposed API permission through the web app scope request. For Entra, the SPA should include the API scope in `VITE_OIDC_SCOPE`, for example `api://<application-id-uri>/<scope-name>`.
- App roles: define `viewer`, `operator`, and `admin`, or map security groups to a `ccm_role` claim through token claims configuration.
- MFA: enforce through Conditional Access. Configure `OIDC_MFA_CLAIM` only if the token contains a reviewed exact claim/value proving MFA.

Environment mapping:

```text
OIDC_ISSUER=https://login.microsoftonline.com/<tenant-id>/v2.0
OIDC_AUDIENCE=<aud value observed in Entra access token, often the application ID URI or API app/client ID>
OIDC_JWKS_URL=https://login.microsoftonline.com/<tenant-id>/discovery/v2.0/keys
OIDC_ROLE_CLAIM=ccm_role
VITE_OIDC_AUTHORITY=https://login.microsoftonline.com/<tenant-id>/v2.0
VITE_OIDC_SCOPE=openid profile email api://<application-id-uri>/<scope-name>
VITE_OIDC_AUDIENCE=
```

Validation notes:

- Entra API access is normally requested through `scope`, not an Auth0-style `audience` query parameter. Leave `VITE_OIDC_AUDIENCE` blank for Entra unless the chosen client library and provider configuration specifically require it.
- Inspect a staging access token without committing or pasting it into docs. Confirm `aud` exactly matches backend `OIDC_AUDIENCE`, the expected role claim is present, and the token is an access token for the backend API rather than only an ID token.
- If Entra emits `roles` or `groups` instead of `ccm_role`, either configure a `ccm_role` claim transformation or set `OIDC_ROLE_CLAIM` to the reviewed claim. The backend accepts arrays and uses the highest recognized app role.
- `GET /v1/me` must pass with the Entra access token before any PHI pilot.
- Confirm guest users and external accounts are blocked unless explicitly approved.
- Confirm offboarding removes role assignment and invalidates future token acquisition.

## Cloudflare Access-Style Path

Use Cloudflare Access only after the owner confirms the Zero Trust plan, gateway design, and BAA/HIPAA posture. Cloudflare Access can be used either as an OIDC-compatible identity layer or as a trusted access gateway. Do not treat a public identity header as trusted unless the backend has a separate trusted assertion design.

OIDC-compatible path:

- Configure a staging Access/OIDC application first.
- Ensure the browser receives a standards-compliant OIDC access token suitable for backend bearer authentication.
- Ensure the backend can validate issuer, audience, expiration, signature through JWKS, and role claim.
- Emit or map `ccm_role` to `viewer`, `operator`, or `admin`.

Trusted gateway path:

- Follow `docs/web-sync/production-auth-plan.md` before implementation.
- The gateway must strip inbound identity headers from the public internet.
- The gateway must inject verified identity only after successful staff auth.
- The backend must require a separate trusted assertion secret/header before accepting gateway identity.
- This path is not implemented by the current backend; do not use it for PHI until a separate PR adds and tests it.

## Role Mapping

Use the least privilege required.

- `viewer`: dashboard, list, case detail, freshness, non-sensitive audit summary.
- `operator`: viewer permissions plus create and conflict-safe edit.
- `admin`: operator permissions plus archive/soft delete and approved operational administration.

For providers that emit group arrays, configure the claim so only the three approved values appear. The backend can read an array claim and uses the highest recognized app role, so do not place users in broader groups that accidentally include `admin`.

## MFA Claim Guidance

MFA is mandatory as an owner policy for PHI production. Token-claim enforcement is optional only if the provider exposes a reliable claim.

If token-claim enforcement is used:

- Set `OIDC_MFA_CLAIM` to the exact claim name.
- Set `OIDC_REQUIRED_MFA_VALUE` to the exact required value.
- Confirm `amr=["pwd"]` or other password-only claims fail.
- Confirm `amr=["pwd","mfa"]` or the provider-approved equivalent passes.
- Confirm scalar values must exactly match.
- Do not accept generic truthy MFA claims.

If the provider does not expose a reliable MFA token claim, leave `OIDC_MFA_CLAIM` and `OIDC_REQUIRED_MFA_VALUE` unset and document the MFA enforcement evidence from the provider policy before PHI pilot signoff.

## Smoke Checks

Run these checks against staging first and then against production-equivalent synthetic infrastructure. Use synthetic records only.

1. Web shows OIDC sign-in, not manual token login.
2. OIDC redirect reaches the selected provider.
3. Callback returns to `/auth/callback` and then the dashboard.
4. `GET /v1/me` returns verified actor ID, email if available, role, and `authMode=oidc`.
5. Viewer can list and open synthetic cases.
6. Viewer cannot create, edit, or archive.
7. Operator can edit a synthetic case.
8. Admin can archive a synthetic case only if intentionally tested.
9. Forged `X-User-Role` and `X-User-Id` headers do not change actor or role.
10. Wrong audience token fails.
11. Wrong issuer token fails.
12. Missing role claim fails.
13. Unknown role fails.
14. Missing or incorrect MFA value fails when MFA claim gating is configured.
15. Stale write returns HTTP `409` with `sync_conflict`.
16. Audit events use verified actor ID and verified role.
17. Browser console has no tokens, auth codes, patient identifiers, OCR, notes, attachments, or case payload dumps.
18. Backend logs have no tokens, auth headers, database URLs, patient identifiers, OCR, notes, attachments, or raw request bodies.
19. Web CSP allows only the production backend and selected IdP origins needed for login/callback/API calls.
20. `SYNTHETIC_OIDC_IDP_ENABLED=false` is confirmed before PHI pilot.

## Owner Signoff Checklist

Complete this before any PHI pilot:

- Provider selected:
- Provider BAA/HIPAA posture confirmed:
- Hosting/database/logs/backups/auth BAA/HIPAA posture confirmed:
- Staging app/client created:
- Production app/client created separately:
- MFA policy selected:
- MFA claim enforcement decision recorded:
- Role roster approved for `viewer`:
- Role roster approved for `operator`:
- Role roster approved for `admin`:
- Offboarding owner assigned:
- Offboarding maximum removal time approved:
- Emergency access process defined:
- Emergency offboarding process defined:
- Audit review cadence defined:
- Audit retention approved:
- First PHI pilot scope approved:
- Synthetic production smoke completed:
- Database backup/restore drill completed:
- Production preflight returned `PASS`:
- No iPhone sync enabled:
- Owner go/no-go decision:
