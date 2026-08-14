# CaseProof Provider-Neutral OIDC Admission

Updated: 2026-08-13

## Purpose

This contract prepares hosted **synthetic-only** CaseProof admission without choosing or configuring an identity vendor. It separates authenticated identity evidence from the current Render hosting adapter so a provider can change without weakening the application contract.

The committed state is dormant. It creates no account, resource, DNS record, deployment, ingress rule, session, or external connection.

## Required Identity Contract

- Hosted synthetic mode uses external HTTPS OIDC and disables the built-in synthetic role-selector IdP.
- The issuer, JWKS URL, browser authority, client ID, redirect URI, audience, exact MFA value, and provider configuration evidence remain protected inputs. The repository stores only reviewed SHA-256 bindings.
- The backend audience is exactly `ccm-caseproof-synthetic-staging-api`.
- Subject, email, role, and MFA claims are exactly `sub`, `email`, `ccm_role`, and `amr`.
- `ccm_role` is exactly one scalar `viewer`, `operator`, or `admin`. Arrays, multiple roles, unknown roles, and claim ambiguity fail closed.
- MFA requires the exact token-carried value `mfa`; admission does not infer MFA from a provider dashboard or a browser session.
- The issuer and browser authority must match, the issuer and JWKS URL must share an external HTTPS origin, and the redirect must be the exact reviewed web origin plus `/auth/callback`.

`deploy/caseproof-oidc-admission-evidence.json` is the repository evidence contract. `scripts/caseproof-oidc-admission-preflight.mjs --expect-dormant` proves the committed closed state. `--require-admitted` can pass only with one reviewed evidence record and matching protected inputs.

## Restricted-Ingress Evidence

The Render Blueprint remains a hosting adapter, not the identity authority. Admitted hosted evidence requires the same reviewed canonical public IPv4 CIDRs for database, backend, and web resources plus a protected capability-evidence SHA-256 binding.

That binding records an owner-reviewed capability assertion. It is not a live provider query, applied-rule check, reachability test, deployment receipt, or proof that a plan has been purchased. Live provider verification and rule application remain separate action boundaries.

## Fail-Closed Boundaries

The preflights are local, read-only checks with fixed sanitized output. They do not call an OIDC provider, Render, DNS, GitHub APIs, or any deployment tool. Raw provider values are excluded from data-plane, acceptance, observer, and human-trial child environments.

PHI, real identifiers, production enablement, deployment, sending, uploads or storage expansion, public links, real lab exchange, real-case AI, clinical behavior, VA or external data sharing, paid services, vendor configuration, and ingress changes remain closed.

## Acceptance Handoff

Hosted acceptance uses the separate `caseproof-hosted-external-oidc-handoff.md` contract. It receives no raw issuer, JWKS, client, audience, or MFA configuration. One protected short-lived bearer bundle is materialized outside the checkout, only its path enters the caged mission, and `/v1/me` supplies the authoritative actor and scalar role. This is post-login session evidence only; it does not prove the provider's interactive login.

## Admission Sequence

1. Keep both evidence files dormant in ordinary CI.
2. Separately select and configure an authenticated OIDC provider outside this repository.
3. Record owner-reviewed hashes and protected inputs without committing raw provider values.
4. Verify supported restricted-ingress capability and record its protected evidence hash.
5. Run the combined hosted admitted preflight in the protected, main-only admission environment; it invokes this provider-neutral validator with the same protected inputs.
6. Treat a pass as authorization evidence for the exact reviewed candidate only. A pass does not deploy, open ingress, or prove hosted runtime behavior.
