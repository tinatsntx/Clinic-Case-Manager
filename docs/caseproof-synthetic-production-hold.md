# CaseProof Synthetic Production-Hold Choice

Updated: 2026-08-16
Status: local implementation candidate; controlled internal synthetic usability only

## Purpose

After the published missing-information resolution marker is current for the exact `missing_information` packet, the accepted synthetic tester must record one fixed production-hold choice before route review, human review, handoff, Report-Back, or Readout can advance.

The visible choices are **Hold for missing information** and **Continue human review**. Recording a choice does not modify packet facts, approve a case, communicate with a lab, enable production, or claim that missing clinical information was actually supplied.

## Authoritative Flow

1. The authenticated `operator` must belong to exactly one active demo workspace that has exactly one owner and one accepted invitation bound to that same operator.
2. The workspace must contain the exact three canonical synthetic summaries and exactly one `missing_information` summary.
3. The operator must already have a current published resolution marker for that summary and the first three Review checkpoints: intake, evidence, and missing-information review.
4. An `If-Match`-bound request records exactly one fixed choice for the current Review revision:
   - `hold_for_missing_information`
   - `continue_human_review`
5. Route and human-review checkpoints, handoff, Report-Back, and Readout remain closed until the current choice is `continue_human_review`.
6. `hold_for_missing_information` is a real hold. Later Review stays closed until the tester replaces it with `continue_human_review` using the current ETag.
7. Owner reset deletes the choice before workspace teardown. Follow-up retest preparation removes the prior choice atomically before reopening Review. Replacement, reset, duplicate membership, contradictory invitation state, cross-workspace data, stale revision, duplicate rows, or incomplete cardinality fails closed.

## Runtime Contract

- Gate: `CASEPROOF_SYNTHETIC_TRIAL_PRODUCTION_HOLD_CHOICE_ENABLED`.
- Profiles: enabled only by the synthetic-staging profile; explicitly false in production and PHI profiles.
- Read: `GET /v1/caseproof/synthetic-trial-workspace/production-hold-choice`.
- Record: `PUT /v1/caseproof/synthetic-trial-workspace/production-hold-choice/:summaryId` with a constrained body `{ "choice": "hold_for_missing_information" | "continue_human_review" }` and the quoted choice ETag `{workspaceId}:{summaryId}:{revision}` (`0` to create).
- Create accepts either choice. Exact retry of the same choice is idempotent. `hold_for_missing_information` may be replaced by `continue_human_review`. The reverse transition fails closed.
- Response: minimized workspace ID, summary ID, display order `1`, choice, revision, source Review revision, and source resolution revision `1`.
- Owner projection: no hold record, choice payload, or participant identity is returned. The existing server-derived participant stage stays at `review` until later Review can advance.

## Stored Data

Migration `034_caseproof_synthetic_trial_production_hold_choices.sql` stores only workspace scope, demo/synthetic invariants, the internal authenticated actor key required for authorization, summary scope, fixed schema values, the two-value choice, optimistic revision, source Review revision, source resolution revision `1`, and server timestamps. The actor key is never shown in the owner projection or hold API response. There is no free text, patient field, contact detail, claim code, payload, upload, attachment, approval, route, send, AI output, or clinical data.

## Evidence Meaning

This choice proves only that the authenticated internal synthetic participant recorded a fixed hold-or-continue exercise under the recorded workspace, resolution marker, and Review revision. It does not prove real-world identity, comprehension, independent human completion, unfamiliarity, outside-lab validation, clinical correctness, case approval, production readiness, or PHI authority. Browser automation and Tina-assisted rehearsal remain assisted internal synthetic evidence.

## Closed Boundaries

No PHI, real patient identifier, VA data, real prescription data, photo, upload/storage expansion, sending, email delivery, public link, real lab exchange, AI/model call, production enablement, deployment, external sharing, or paid/vendor action is introduced.
