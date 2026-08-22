# CaseProof Facilitated Vision Observation

The four-case Dental Evidence Intelligence Trial can produce one minimized owner observation after all four synthetic packets, 20 fixed image checks, and six fixed comprehension checks are complete.

This observation is deliberately separate from the prior synthetic asset-set acceptance in `docs/caseproof-synthetic-asset-acceptance.md`. The asset receipt records Tina's visual decision for the exact fixture manifest. This document records only a later facilitated tester observation; neither receipt substitutes for the other.

## Stored Contract

The authenticated owner explicitly attests that the selected fixed context describes the synthetic session they observed. The server stores only the fixture-set version, fixed aggregate counts, one owner-selected session context, four true synthetic-session conditions, timestamps, revision, and explicit boundary labels. It never stores tester identity, actor identity in the receipt, packet decisions, per-item checklist answers, notes, free text, images, OCR, Rx contents, prompts, raw model output, account IDs in API responses, or PHI.

The session context is exactly `unfamiliar_dental_tester_observed` or `assisted_rehearsal`. Recording requires exactly 20 image outcomes and six comprehension outcomes. Exact replay is idempotent; conflicting replay, duplicate or ambiguous active membership, cross-account access, malformed state, and stale closeout fail closed.

## Owner Closeout

An admin-facilitated observation starts as `recorded`. The owner can make the one-way, ETag-bound transition to `closed_synthetic_only`. Closeout is not approval, asset acceptance, clinical validation, outside-lab validation, production readiness, or M1 graduation.

The receipt always states:

- scope: `facilitated_internal_synthetic`
- independent human identity: `not_proven`
- outside-lab validation: `not_claimed`
- approval: `not_granted`
- production: `closed`
- PHI: `excluded`
- evidence basis: `owner_attested_aggregate_only`
- workflow completion proof: `not_server_verified`

## Runtime Boundary

These routes exist only on the ordinary authenticated admin host when the fixture-only synthetic vision feature and database-backed store are available. They do not register on the isolated tester host, which remains database-free and limited to its exact vision route tree.

When the authenticated admin has no active synthetic demo membership, the UI offers one explicit **Prepare synthetic trial workspace** action. Preparation reuses exactly one eligible private synthetic CaseProof account and creates one private active `demo` account plus one synthetic owner membership only when none exists. Trial and vision preparation share the same exact-actor lock so concurrent requests cannot create duplicate active scopes. The response returns no account or membership ID and is idempotent for the resulting owner scope. Any existing ineligible, duplicate, malformed, or ambiguous membership fails closed. The browser cannot supply an actor or account ID, and there is no seed or implicit preparation on page load.

All real photos, uploads, PHI, persistence of packet evidence or AI output, sending, exchange, public links, automatic approval, production-case AI, and production enablement remain closed.
