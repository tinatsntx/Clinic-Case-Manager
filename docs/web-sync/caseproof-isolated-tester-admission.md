# CaseProof Isolated Tester Admission

## Status

The repository contains a dormant, fixture-only CaseProof tester host candidate. It is not deployed or admitted. The committed Blueprint contains only backend and web services, keeps both ingress surfaces deny-all, disables automatic deployment, creates no database, and leaves provider OIDC plus the vision bearer token as protected inputs.

## Immutable Host Boundary

`CASEPROOF_SYNTHETIC_TESTER_HOST_ENABLED=true` selects the isolated process topology independently from runtime activation. That host can never fall back to the ordinary CCM route tree.

With both activation flags false, the backend registers only:

- `GET /health`

Identity, vision, CCM, patient, case, sync, import, report, account, lab, workspace, exchange, export, improvement, and AI-extract routes are absent and return `404`. The signed-out web surface truthfully says evaluator access is closed and offers no sign-in action.

After a separately reviewed activation sets both `CASEPROOF_SYNTHETIC_TESTER_ENABLED=true` and `CASEPROOF_SYNTHETIC_VISION_DEMO_ENABLED=true`, the same host registers only:

- `GET /health`
- `GET /v1/me`
- `GET /v1/internal/caseproof/synthetic-vision/fixtures`
- `GET /v1/internal/caseproof/synthetic-vision/fixtures/:fixtureId/assets/:assetId`
- `POST /v1/internal/caseproof/synthetic-vision/reviews`

Only an exact scalar `ccm_role=caseproof_tester` provider claim is accepted. Viewer, operator, admin, mixed, and array role claims fail authentication on this host. The exact provider bindings are `sub`, `email`, `ccm_role`, and `amr=mfa`; issuer and JWKS must use the same reviewed HTTPS origin.

Startup requires production provider OIDC, dev auth off, the synthetic IdP off, no `DATABASE_URL`, seed and migrations off, every non-vision runtime flag off, and a dedicated synthetic-vision bearer token of at least 32 characters. The web build contains only the CaseProof sign-in, guided four-packet workbench, sign-out, and policy links.

## Dormant Proof

Run:

```powershell
node scripts/caseproof-synthetic-tester-admission-preflight.mjs --expect-dormant
```

The preflight verifies the normalized Blueprint hash, exact two-service shape, deny-all ingress, no automatic deployment, no database binding, exact inactive runtime values, protected inputs, one fixed OIDC audience, exact claim bindings, and the isolated web-host settings. CI runs the same proof.

A future reviewed activation must pass the separate admitted contract:

```powershell
node scripts/caseproof-synthetic-tester-admission-preflight.mjs --expect-admitted
```

That mode requires hash-bound admitted evidence, a reviewed provider-configuration fingerprint, a UTC review timestamp, non-empty restricted CIDRs applied identically to backend and web, both backend activation flags and the web vision flag on, and every dormant boundary still intact. It intentionally fails against the currently committed dormant files.

## Admission Still Required

Before a tester receives a URL, separately review and record:

1. A dedicated provider OIDC application with exact subject, email, scalar tester-role, MFA, redirect, issuer, audience, and same-origin JWKS bindings.
2. Supported restricted ingress for both the web and backend services.
3. A dedicated non-reused vision token and pinned proxy origin.
4. Exact-SHA deployment with activation flags off, followed by health-only and route-absence smoke proof.
5. A reviewed change that enables both backend activation flags and the web vision flag together.
6. Responsive sign-in, four-packet review, complete multi-action readout, reset, sign-out, direct-origin denial, safe logs, and rollback.

No provider setting, CIDR, deployment, DNS, secret, or paid resource is changed by this repository slice. It proves neither Tina's asset acceptance nor unfamiliar-human comprehension. No PHI, real photos, uploads, persistence, sending, exchange, public link, clinical AI, diagnosis, or automatic approval is permitted.
