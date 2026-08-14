# CaseProof Synthetic Missing-Information Resolution

Updated: 2026-08-14
Status: local publication candidate; controlled internal synthetic usability only

## Purpose

The accepted synthetic tester must actively resolve the one fixed `missing_information` packet before Review can advance. The visible participant action is **Record synthetic resolution**. It records completion of the exercise; it does not modify packet facts, approve a case, communicate with a lab, or claim that missing clinical information was actually supplied.

## Authoritative Flow

1. The authenticated `operator` must belong to exactly one active demo workspace that has exactly one owner and one accepted invitation bound to that same operator.
2. The workspace must contain the exact three canonical synthetic summaries and exactly one `missing_information` summary.
3. The operator must record the first three Review checkpoints for that summary: intake, evidence, and missing-information review.
4. A bodyless, `If-Match`-bound request records one fixed marker for the current Review revision.
5. Route and human-review checkpoints, handoff, Report-Back, and Readout remain closed until that marker is present and current.
6. Owner reset deletes the marker before workspace teardown. Replacement, reset, duplicate membership, contradictory invitation state, cross-workspace data, stale revision, duplicate rows, or incomplete cardinality fails closed.

## Runtime Contract

- Gate: `CASEPROOF_SYNTHETIC_TRIAL_MISSING_INFORMATION_RESOLUTION_ENABLED`.
- Profiles: enabled only by the synthetic-staging profile; explicitly false in production and PHI profiles.
- Read: `GET /v1/caseproof/synthetic-trial-workspace/missing-information-resolution`.
- Record: bodyless `PUT /v1/caseproof/synthetic-trial-workspace/missing-information-resolution/:summaryId` with the quoted current Review ETag.
- Response: minimized workspace ID, summary ID, display order `1`, state `recorded`, revision `1`, and source Review revision.
- Owner projection: no resolution record or participant identity is returned. The existing server-derived participant stage stays at `review` until the marker is valid.

## Stored Data

Migration `033_caseproof_synthetic_trial_missing_information_resolutions.sql` stores only workspace scope, demo/synthetic invariants, the internal authenticated actor key required for authorization, summary scope, fixed schema/revision/state values, source Review revision, and server timestamp. The actor key is never shown in the owner projection or resolution API response. There is no free text, patient field, contact detail, claim code, payload, upload, attachment, decision, approval, route, send, AI output, or clinical data.

Pino explicitly redacts `claimCode` and nested claim-code fields. Raw invitation codes remain memory-only and disappear on reload, identity change, reset, or replacement.

## Evidence Meaning

This marker proves only that the authenticated internal synthetic participant invoked the fixed exercise action under the recorded workspace and Review revision. It does not prove real-world identity, comprehension, independent human completion, unfamiliarity, outside-lab validation, clinical correctness, case approval, production readiness, or PHI authority. Browser automation and Tina-assisted rehearsal remain assisted internal synthetic evidence.

## Closed Boundaries

No PHI, real patient identifier, VA data, real prescription data, photo, upload/storage expansion, sending, email delivery, public link, real lab exchange, AI/model call, production enablement, deployment, external sharing, or paid/vendor action is introduced.
