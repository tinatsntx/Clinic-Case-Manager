# CaseProof Bounded Follow-Up Retest

Updated: 2026-08-14

## Contract

CaseProof permits exactly one server-authoritative, in-place follow-up retest after a non-empty initial fixed observation in the same synthetic trial workspace. The accepted participant repeats `Setup -> Review -> Report-Back -> Readout`. The owner then compares only the fixed friction categories as `resolved`, `repeated`, or `new`.

The retest is limited to two attempts total: one initial observation and one follow-up retest. The limit is enforced by server state, not by the visibility of a browser control. Duplicate, contradictory, stale, cross-workspace, or incomplete state fails closed. The server-only `completed_at` marker records that the second attempt has been completed; it contains no participant identity, claim code, free text, URL, screenshot, patient identifier, or PHI.

The capability is synthetic-only and facilitated for internal usability work. Tina may prepare the workspace and a participant may use a separate browser, but browser automation, Tina-assisted preparation, local rehearsal, and internal observation are not independent outside-lab validation. An internal result must not be described as independent human completion, outside-lab validation, production readiness, approval, or clinical evidence.

The retest inherits the source observation's fixed Facilitated Session Context and cannot change it. Legacy version 1 observations remain `not_recorded`; version 2 observations carry `unfamiliar_dental_tester_observed` or `assisted_rehearsal`. See `docs/caseproof-facilitated-session-context.md`.

## Stored Boundary

Migration `031_caseproof_synthetic_trial_follow_up_retests.sql` adds the metadata-only table `caseproof_synthetic_trial_follow_up_retests`; migration `032_caseproof_synthetic_trial_observation_context.sql` adds the constrained inherited context. Both are local/test/development/synthetic-staging schema only and remain behind production-forbidden gates. The table records fixed category choices, source revisions, attempt `2` of `2`, inherited context, and the server-only completion marker. It does not store raw case material, patient data, notes, attachments, prompts, model output, or participant identity.

## Closed Boundaries

PHI, real patient or VA information, production enablement or deployment, sending or automatic email, uploads or storage expansion, public links, real lab exchange, real-case AI, diagnostic or clinical behavior, VA or external data sharing, and paid or vendor actions remain closed.

## Reset And Recovery

Owner reset removes the retest and dependent participant progress atomically within the synthetic workspace boundary. A reset workspace cannot reuse the old retest or invitation state. The owner and participant views remain separate, and raw invitation codes remain memory-only.
