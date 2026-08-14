# CaseProof Hosted External OIDC Handoff

Updated: 2026-08-13

## Status

This is a dormant, provider-neutral hosted-synthetic acceptance contract. It removes the hosted acceptance dependency on the built-in synthetic role selector. It does not select or configure an identity provider, create hosted resources, open ingress, deploy, or admit a participant.

The complete exact-local PKCE, API, browser, reset, rollback, privacy, and concurrency rehearsals remain the executable regression baseline. Hosted mode must never call `/synthetic-oidc`.

## Protected Bundle

The protected GitHub environment supplies one short-lived JSON secret with exactly:

```json
{
  "contractVersion": 1,
  "expiresAt": "<UTC ISO timestamp>",
  "tokens": {
    "viewer": "<owner actor with viewer role>",
    "ownerOperator": "<same owner actor with operator role>",
    "participantOperator": "<distinct participant actor with operator role>",
    "admin": "<admin actor>"
  }
}
```

The bundle timestamp and every JWT `exp` must leave between 15 minutes and two hours, and the bundle timestamp may not outlive any token. Tokens must be distinct printable three-part JWT bearer values; signature, issuer, audience, scalar role, and MFA verification remain backend responsibilities. The workflow materializes the bundle once in a randomized `0700` runner-job temp directory and `0600` file outside the checkout, passes only its path into the process cage, and removes the file and directory in an unconditional finalizer. A later run scavenges only expired, owner-matching generated directories after the maximum credential window. The path, never the token JSON, is present in mission environments. Tokens are excluded from command arguments, workflow outputs, artifacts, URLs, logs, and committed files.

The data-plane runner must be a dedicated single-job disposable host. Unix owner permissions do not isolate secrets from another process running as the same account, so shared or concurrently reused same-UID runners are not admitted by this contract. Abnormal host loss can skip the finalizer; short token expiry, disposable-host destruction, and bounded next-run scavenging are all required defenses.

## Verification

The API rehearsal presents each token to `/v1/me`. The backend-verified result must be OIDC with exact scalar roles: viewer, operator, operator, and admin. Viewer and owner-operator must resolve to the same actor; participant-operator must resolve to a different actor. The browser initially marks the session unverified and proceeds only after the existing app verifies it through `/v1/me` and replaces the actor, role, and `backendVerified` state.

The runtime monitor uses only the bundle's viewer token and remains GET-only. Hosted API and browser mutation allowlists contain no identity-provider mutation. Raw bundle claims are never trusted for actor identity, role, membership, account scope, or MFA; those remain backend JWT-verification responsibilities.

## Evidence Boundary

Hosted browser automation proves a `post_login_session_handoff`. It does not prove the provider's interactive authorization-code page, the human's real-world identity, an independently completed outside-lab trial, or absence of coaching. Any observer-assisted run remains synthetic-only and requires the existing fixed observer attestation after the durable evaluation receipt.

The committed hosted target registry remains empty, ingress remains deny-all, and hosted runtime flags remain off. PHI, production enablement, sending, uploads/storage expansion, public links, real lab exchange, real-case AI, clinical or diagnostic behavior, VA/external sharing, and paid/vendor actions remain closed.
