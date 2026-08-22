# CaseProof Isolated Tester Admission

## Status

The repository contains a dormant, fixture-only CaseProof tester host candidate. It is not deployed or admitted. The committed Blueprint keeps database, backend, and web ingress deny-all, disables automatic deployment, and leaves provider OIDC plus the vision bearer token as protected inputs.

## Runtime Boundary

When `CASEPROOF_SYNTHETIC_TESTER_ENABLED=true`, the backend registers only:

- `GET /health`
- `GET /v1/me`
- `GET /v1/internal/caseproof/synthetic-vision/fixtures`
- `GET /v1/internal/caseproof/synthetic-vision/fixtures/:fixtureId/assets/:assetId`
- `POST /v1/internal/caseproof/synthetic-vision/reviews`

All normal CCM, patient, case, sync, import, report, account, lab, workspace, exchange, export, improvement, and AI-extract routes are absent and return `404`. Only an exact scalar `ccm_role=caseproof_tester` provider claim is accepted. Viewer, operator, admin, mixed, and array role claims fail authentication on this host.

Startup requires production OIDC, MFA, dev auth off, the synthetic IdP off, seed and migrations off, every non-vision runtime flag off, and a dedicated synthetic-vision bearer token of at least 32 characters. The web build shows a CaseProof-only sign-in, workbench, policy links, and signed-out screen.

## Dormant Proof

Run:

```powershell
node scripts/caseproof-synthetic-tester-admission-preflight.mjs --expect-dormant
```

The preflight verifies the complete normalized Blueprint hash, exact service and database identities, deny-all ingress, no automatic deployment, required true/false runtime values, protected inputs, one fixed OIDC audience, and exact tester-host web settings. CI runs the same proof.

## Admission Still Required

Before a tester receives a URL, separately review and record:

1. Dedicated provider OIDC application, exact scalar tester-role assignment, MFA, redirect, issuer, audience, and JWKS.
2. Supported restricted ingress for the web, backend, and empty synthetic database.
3. Dedicated non-reused vision token and pinned proxy origin.
4. Exact-SHA deployment with flags off first, fail-closed smoke, then the narrow tester and vision flags.
5. Responsive login, four-packet review, reset, sign-out, direct-origin denial, logs, and rollback.

No provider setting, CIDR, deployment, DNS, secret, or paid resource is changed by this repository slice. It proves neither Tina's asset acceptance nor unfamiliar-human comprehension. No PHI, real photos, uploads, persistence, sending, exchange, public link, clinical AI, diagnosis, or automatic approval is permitted.
