# CaseProof Internal Synthetic Observation Record

Updated: 2026-08-14

## Status

This is a bounded owner-only record for a facilitated internal synthetic usability session. It is a product artifact for Tina's review of what happened in the CaseProof workflow; it is not outside-lab validation, independent-human proof, approval, production readiness, or a clinical record.

## Contract

- The owner may record only fixed friction categories: `trial_entry`, `workspace_setup`, `packet_review`, `report_back`, and `readout_next_action`.
- Every new record requires exactly one owner-only Facilitated Session Context: `unfamiliar_dental_tester_observed` or `assisted_rehearsal`. Version 1 records display `not_recorded`; new writes cannot use it. See `docs/caseproof-facilitated-session-context.md`.
- The session conditions are fixed: a participant-controlled browser, visible in-app guidance, and synthetic data only.
- The record is available only after an accepted separate participant completes `Setup -> Review -> Report-Back -> Readout` and the evaluation receipt exists.
- The write is bound to the current Report-Back revision with `If-Match`.
- An exact retry is immutable and idempotent. A conflicting retry, stale revision, duplicate state, contradictory state, cross-workspace state, or incomplete prerequisite fails closed.
- The follow-up retest inherits the original context and cannot reclassify it.
- Owner reset deletes the observation before tearing down the dependent trial state. A reset record cannot be reused.
- The owner projection contains only the fixed categories, fixed conditions, fixed result labels, and server-derived posture. It contains no participant identity, actor ID, claim code, free text, screenshot, URL, or other stable identifier.

## Interpretation

The record says only that an owner recorded a facilitated synthetic observation under the fixed conditions and selected a bounded context. `unfamiliar_dental_tester_observed` is an owner observation, not identity verification. It does not prove independent human identity or completion, unfamiliarity, comprehension, outside-lab validation, approval, acceptance, production readiness, or PHI authority. Browser automation, Tina-assisted preparation, and local rehearsal must use `assisted_rehearsal`, never be upgraded into human-trial evidence.

## Closed boundaries

PHI, real patient or VA information, production enablement or deployment, sending, email delivery, uploads or storage expansion, public links, real lab exchange, real-case AI, diagnostic or clinical behavior, external data sharing, and paid or vendor actions remain closed.

## Next loop

The bounded in-place retest is implemented and inherits the original Facilitated Session Context. The accepted participant repeats `Setup -> Review -> Report-Back -> Readout`; the owner compares fixed categories as `resolved`, `repeated`, or `new`; and the server-only `completed_at` marker closes the explicit two-attempt limit. This remains facilitated internal synthetic usability capability, not independent outside-lab validation.

After this milestone, the active goal continues with a bounded synthetic follow-up/retest loop unless actual human observations are available. Any actual human findings must be recorded as factual observations and must not be fabricated, inferred from automation, or treated as independent outside-lab validation.
