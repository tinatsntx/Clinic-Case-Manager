# CaseProof Isolated Tester Admission

## Status

The repository contains a dormant, fixture-only CaseProof tester host candidate. It is not deployed or admitted. The committed Blueprint contains backend, web, and a dedicated private vision-proxy service. The two public ingress surfaces remain deny-all; the proxy has no public URL, automatic deployment is disabled, no database exists, extraction and provider evaluation are off, and provider OIDC plus dedicated vision credentials remain protected inputs.

The web artifact is also isolated at build time. `npm run build:caseproof-tester` compiles `caseproof-tester.html` and `tester-main.tsx`, omits PWA/public assets, uses a narrow fixture-only client, and fails if emitted JavaScript contains ordinary CCM clinical, sync, import, improvement, account-scope, or lab-directory routes.

Admission is bound to one reviewed OIDC client through exact scalar `azp` or `client_id`, one approved tester `sub`/email commitment pair, exact `caseproof_tester` role, and MFA. `CASEPROOF_SYNTHETIC_TESTER_ASSET_ACCEPTANCE_SIGNING_KEY` authenticates the minimized 20-image acceptance envelope with HMAC-SHA-256; the receipt SHA remains an integrity fingerprint and is never treated as authorization by itself. All keys and identity inputs are protected Blueprint values. A missing, malformed, mismatched, or forged value keeps vision routes absent.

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

Startup requires production provider OIDC, dev auth off, the synthetic IdP off, no `DATABASE_URL`, seed and migrations off, every non-vision runtime flag off, a full 40-character build commit, and a dedicated synthetic-vision bearer token of at least 32 characters. Activation also requires the exact current asset-manifest SHA-256, the SHA-256 fingerprint of Tina's manifest-bound accepted receipt, and the bounded evidence JSON copied from the accepted owner UI. The backend reparses that object, reconstructs the canonical minimized receipt, recomputes its hash, and requires exact equality with both configured fingerprints. Missing, stale, malformed, expanded, contradictory, or hash-only acceptance evidence keeps every vision route at `404`. The web build contains only the CaseProof sign-in, guided four-packet workbench, sign-out, and policy links.

## Dormant Proof

Run:

```powershell
node scripts/caseproof-synthetic-tester-admission-preflight.mjs --expect-dormant
```

The V3 preflight parses YAML with duplicate-key rejection and verifies the normalized Blueprint hash, exactly three named services, exact service and environment-key sets, a private `pserv` proxy wired through Render `hostport`, deny-all public ingress, no shared proxy origin or extraction credential, no automatic deployment, no database/worker/root-resource drift, exact inactive runtime values, protected inputs, one fixed OIDC audience, exact claim bindings, an exact dormant `connect-src` limited to self and the isolated backend, and the isolated web-host settings. CI runs the same proof.

After the health-only runtime proof below has a protected exact-SHA receipt, a future reviewed activation must pass the separate admitted contract:

```powershell
node scripts/caseproof-synthetic-tester-admission-preflight.mjs --expect-admitted
```

That mode requires hash-bound admitted evidence, the exact accepted fixture-set version and asset-manifest digest, a valid acceptance-receipt fingerprint, a bounded provider configuration whose hash is recomputed locally, a bounded Render capability record whose hash is recomputed locally, the provider's canonical HTTPS origin, a UTC review timestamp, non-empty IPv4 restricted CIDRs applied identically to backend and web, both backend activation flags and the web vision flag on, and every dormant boundary still intact. Provider capability, review, and receipt timestamps must be recent, nonfuture, and causally ordered. Protected workflow values must exactly match the reviewed issuer, JWKS, authority, client, distinct subject/email SHA-256 commitments, manifest, receipt, and minimized acceptance JSON. The preflight recomputes the acceptance HMAC under the protected signing key; a hash-shaped or forged signature fails. The allowlist is limited to eight CIDRs and at most 32 total IPv4 addresses, so multiple broad ranges cannot recreate public access. The provider configuration binds issuer, JWKS, authority, client, redirect, audience, email, exact scalar tester role, and MFA inputs. The capability record requires supported restricted ingress plus applied web/backend rules on a supported Render workspace tier. The admitted web CSP must add the exact provider origin once to `connect-src`; missing, HTTP, wildcard, path-bearing, duplicate, or mismatched sources fail closed. It intentionally fails against the currently committed dormant files.

Before activation, a reviewed restricted health-only deployment must pass:

```powershell
node scripts/caseproof-synthetic-tester-admission-preflight.mjs --expect-health-only
```

Health-only uses the same hash-bound provider configuration, Render capability record, review timestamp, and identical non-empty IPv4 allowlists as admitted mode. It keeps both backend activation flags and the web vision flag false, keeps the provider origin out of browser `connect-src`, registers only `/health`, and requires the dedicated `ccm-caseproof-synthetic-tester-api` backend audience. This state makes release provenance, health, headers, and exact route absence provable before any tester sign-in or vision request is possible. The repository preflight validates the static Blueprint and evidence pair. The protected workflow then executes the live read-only smoke below; static metadata cannot produce a health-only pass by itself.

After the reviewed health-only deployment, run the read-only, origin-pinned runtime proof from the exact commit:

```powershell
npm --prefix sync-backend run caseproof:tester-health-only-smoke -- --expected-commit <40-character-sha>
```

It verifies matching full 40-character web and backend commits, fresh no-store backend health, no-store web entry/version/auth surfaces, exact security headers, provider-closed CSP, exact tester backend identity, and twelve closed CCM/CaseProof/import/sync/IdP reads. It sends no credential or write and emits only commit, decision, check counts, and bounded reason codes.

The manual `CaseProof Isolated Tester Admission` GitHub workflow validates either reviewed health-only or admitted committed artifacts on `main` under the `caseproof-isolated-tester-admission` environment. Health-only mode requires the exact reviewed `deployed_sha`. The workflow proves that commit is an ancestor of current `main`, reloads its Blueprint and evidence from Git history, and executes the origin-pinned live smoke against that deployed revision. A later documentation or workflow commit therefore cannot invalidate a still-current reviewed deployment, while any web/backend build mismatch still fails closed. Admitted mode requires an empty `deployed_sha` plus protected environment variables naming an earlier exact 40-character health-only commit SHA and a `health-and-route-absence-reviewed:<same-sha>` runtime-review receipt. The workflow proves that predecessor is an ancestor, reloads its Blueprint and evidence, reruns the health-only preflight, and checks the current admitted pair against protected OIDC/identity/acceptance values without printing them. It has read-only repository permission and contains no deploy, provider, Render, ingress, DNS, or environment mutation command.

## Admission Still Required

Before a tester receives a URL, separately review and record:

1. A dedicated provider OIDC application with exact subject, email, scalar tester-role, MFA, redirect, issuer, audience, and same-origin JWKS bindings.
2. The canonical HTTPS OIDC provider origin recorded in admission evidence and included exactly once in the web `connect-src`.
3. Supported IPv4 restricted ingress for both web and backend, plus the redacted provider capability record required by Contract V3.
4. Dedicated non-reused vision and provider credentials on the private proxy, with the backend still resolving only the Blueprint-bound private `hostport`.
5. Exact-SHA deployment with activation flags off, followed by live health-only and route-absence smoke proof; only then record that predecessor SHA and runtime-review receipt in the protected workflow environment.
6. Tina's live accepted receipt for the exact fixture manifest, then copy the server-generated minimized evidence JSON into the reviewed admission evidence and all three exact evidence values into protected backend configuration.
7. A reviewed change that enables both backend activation flags and the web vision flag together.
8. Responsive sign-in, four-packet review, complete multi-action readout, reset, sign-out, direct-origin denial, safe logs, and rollback.

No provider setting, CIDR, deployment, DNS, secret, or paid resource is changed by this repository slice. It requires but does not fabricate Tina's performed asset acceptance or unfamiliar-human comprehension. No PHI, real photos, uploads, persistence, sending, exchange, public link, clinical AI, diagnosis, or automatic approval is permitted.
