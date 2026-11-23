# Bounded Continuous Improvement Contract

## Status

This is the authoritative contract for the approved bounded continuous improvement system across the iPhone app, Clinic Case Manager web, and CaseProof. It is an implementation direction, not evidence that the system is deployed, collecting live data, or validated by an outside lab.

M1 Capture-to-Vision engineering is versioned and locally green, but remains open until a live provider/browser proof and narration-free use by Tina plus an unfamiliar tester are complete. Local mocks, scripted rehearsal, and CI do not satisfy that gate. Hosted admission remains deferred. Keep improvement backend/default production flags closed until separately proven.

## ImprovementEventEnvelopeV1

The wire schema identifier is `ccm.improvementEvent.v1`. A client event contains only the following fields:

- Required: `eventId` (UUID), `workflowRunId` (random non-identifying token), `occurredAt` (UTC timestamp), `appSurface`, `workflow`, `stage`, `eventType`, `appVersion`, `buildVersion`, and `configurationVersion`.
- Optional: `fieldKey`, `disposition`, `confidenceBand`, `outcomeCode`, `errorCode`, `count`, `durationBucket`, `promptVersion`, `parserVersion`, `modelLabel`, and `evaluatorVersion`.

Every field is an exact allowlist with bounded length and enum values. Unknown keys, duplicate event IDs, malformed versions, invalid timestamps, out-of-range counts, and unbounded strings are rejected. The client never supplies account scope, role class, actor identity, device identity, cohort identity, or a patient/case identity. The authenticated backend derives account scope and coarse role class from verified authentication and fails closed when active membership is missing, duplicated, contradictory, or ambiguous.

The contract prohibits account IDs supplied by clients, actor names, email addresses, patient or case identifiers, images, OCR, Rx contents, notes, free text, raw field values, raw AI responses, prompts, arbitrary URLs, claim codes, tokens, screenshots, traces, and arbitrary JSON. Human-readable audit logs remain separate from improvement events. No event may be used to reconstruct a person, case, image, or clinical record.

## Collection And Storage

The iPhone is the first working surface. Events are collected by allowlisted import, parser, AI-suggestion, human-correction, sync, case-status, rework, and lab-task outcomes. The protected Application Support outbox uses atomic writes and serial access, supports idempotent replay, expires events after 90 days, and is bounded at 10,000 events or 5 MB, whichever is reached first. Corrupt queues fail closed and recover without unbounded growth.

Collection is default-on with a visible opt-out. Opting out stops new collection and removes unsent events. Upload is manual or queued only after exact verified account scope; when scope is unavailable or ambiguous, events stay local. Failed uploads do not discard events. The server deduplicates by event ID and never accepts client-supplied account scope.

The backend retains immutable account-scoped events for 90 days and daily aggregate metrics for 13 months. Evaluation datasets and receipts, workflow configurations, candidate hypotheses, comparison results, releases, canary assignments, and rollback records are versioned and access-controlled. Improvement views are aggregate-only. Role breakdowns require at least five users; smaller cohorts are suppressed. Individual event listings, actor histories, patient/case drill-down, and identity reconstruction are not product features.

## Expansion Order

1. iPhone: local outbox, opt-out, upload contract, Settings readout, and import/workflow instrumentation.
2. Backend: authenticated batch ingestion, aggregate summary, active configuration, candidate/release/rollback records, retention, rate limits, isolation, and cohort suppression.
3. Web: the same allowlisted instrumentation and aggregate-only improvement readout.
4. CaseProof: minimized inference provenance and fixed human dispositions without storing images or raw model output. CaseProof readiness continues to derive from human-reviewed evidence, never directly from AI suggestions.

## Candidate Analysis And Adaptation

Opportunity snapshots are account-safe aggregates. Candidate analysis runs weekly and quality-first only after minimum sample thresholds. Each candidate records the observed problem, supporting metrics, testable hypothesis, target metric, affected surface, risk class, proposed configuration or change, baseline and candidate evaluation results, rollback target, and expiration.

### Admin-Triggered Analysis Run

The weekly analysis is an owner/admin action, `POST /v1/improvement/admin/analysis-runs`, not a scheduler. It sits behind the same `IMPROVEMENT_SYSTEM_ENABLED` 404 gate, authentication, and exact single-membership scope as the other admin routes. The body carries only `schemaVersion`; account, window, and thresholds are fixed server-side. It reads only the caller account's enum-only event metadata (`configuration_version`, `workflow_run_id` for in-database grouping, `event_type`, `event_count`, and the `occurred_at`/`received_at`/`expires_at` timestamps) over the 90-day window, plus this account's release stages and safety signals for the fixed proposal versions. It refuses without persisting if any other event field would be read. It runs no retention; retention stays with scheduled maintenance.

The baseline is exactly `builtin.v1`, the configuration `GET /v1/improvement/config` serves by default; other labels (for example the iPhone's `local-foundation-v1`) are never pooled into it, so an account with no `builtin.v1` runs gets `no_data`. Candidate evidence must be server-verified: a run under a proposed configuration counts only when this account already had a served release (`percent_10`, `percent_25`, or `percent_100`; the synthetic stage is never served) of that exact version that started at or before the server received the run's first event. Client-labeled candidate-version events without such a release are excluded and reported in `candidateEvidence`; the candidate is then recorded with hard gate `not_evaluated` and returned with `releasable: false` and `notReleasableReason: "candidate_evidence_unverified"`. This applies to synthetic accounts too, because this contract does not define client-posted events as synthetic evaluation. Consequence: the first release of a configuration needs a trusted synthetic-evaluation receipt, and no code path produces one today; that producer is an open design item. Candidate expiry derives only from the baseline and counted candidate evidence. A rerun reuses an open candidate only when it is an equivalent analysis-generated runtime candidate whose stored configuration matches the proposal; manually created candidates are never reused, and the response is derived from the stored record. A blocked write rolls back the whole transaction. The analysis never releases: release stays the separate human `POST /v1/improvement/admin/releases` step through synthetic, 10%, 25%, and 100%.

Dataset posture: synthetic accounts record `synthetic`. Non-synthetic accounts default to `posture_hold`: the decision is returned and nothing is persisted. Tina Whatley's Nov 23 2026, 11:43 AM CT decision ("Build the drafts, and I approve overriding the patient-data rule so you can plan the production switch-on (each deploy still comes to me)") authorizes draft code and planning only; it is not an attestation that any account's dataset is de-identified. Persisting `approved_deidentified` for real accounts requires Tina's separate, explicit approval of that dataset posture (which accounts and which dataset policy); the change is then the single constant `improvementAnalysisNonSyntheticDataPosture`. None of this enables the flag or deploys anything. Production flags stay closed until each deploy is separately approved.

Automatic adaptation is limited to exact-schema, nonclinical runtime presentation keys: layout/order, tabs, filters, sorting, optional shortcuts, and optional workflow presentation. Required steps, warnings, readiness logic, identity matching, permissions, audit, retention, PHI controls, notifications, clinical rules, and human-review requirements are structurally unavailable to automatic configuration.

Synthetic evaluation is followed by canary stages of 10%, 25%, and 100% of eligible installations. Each stage requires at least 14 days and 100 completed workflows. A stage does not advance on insufficient volume, missing receipts, ambiguous account scope, safety failure, material increase in human correction or rework, error regression, or abandonment regression. Hard-gate failure rolls back to the last known-good configuration automatically and records the rollback reason.

Prompt, model, evaluator, model-selection, and code candidates require human promotion. They are developed and tested in temporary unpushed worktrees, integrated directly to `main` only after local checks, and verified by exact-SHA CI. No pull request or automatic GitHub Code Review is part of this contract. No model fine-tuning is included.

## Acceptance Checks

The implementation is not accepted until the following are proven with synthetic data and PHI-shaped negative tests:

- M1: versioned prompt/schema/model/fixture/evaluator/configuration metadata is recorded; live flag-off behavior fails closed; live provider/browser proof shows real fixture images; Tina and an unfamiliar tester can complete the causal flow without narration; reset clears session state; no result claims outside-lab or human validation until observed.
- Envelope: valid events round-trip with only allowlisted keys; unknown fields, free text, PHI-shaped strings, identifiers, malformed versions, oversized values, client scope, and ambiguous membership are rejected.
- iPhone outbox: atomic persistence, serial access, idempotent replay, offline retention, corruption recovery, 10,000-event/5 MB limits, 90-day pruning, opt-out purge, failed-upload retry, and exact-scope gating are tested.
- Backend: duplicate events are idempotent; cross-account reads/writes, client account spoofing, duplicate active memberships, insufficient roles, rate-limit overflow, retention expiry, and sub-five-user cohorts fail closed or suppress safely.
- Web and CaseProof: readouts contain only aggregates and bounded configuration state; CaseProof image provenance is minimized; raw images, OCR, Rx contents, raw model output, and identities never enter learning views; readiness remains human-derived.
- Candidates: baseline-versus-candidate scoring, minimum sample hold, hard-gate precedence, synthetic evaluation, 10/25/100 canary progression, 14-day and 100-workflow requirements, rollback, expiry, and restored last-known-good behavior are tested.
- Publication: relevant backend, web, AI-proxy, iOS, Compose, documentation/static, privacy, secret, artifact, and changed-line checks pass before any separately authorized rollout.

## Permanent Boundaries

This system does not accept or learn from PHI, real cases, patient identifiers, real photos, uploads, storage expansion, OCR persistence, Rx contents, notes, free text, public links, sending, real external lab exchange, VA or other external data sharing, clinical or diagnostic decisions, automatic approval, production enablement, deployment, vendor configuration, paid services, or destructive actions. AI case-packet review remains future, human-reviewed, non-diagnostic, gated, and never automatic approval. Security, privacy, account isolation, audit, retention, clinical, readiness, and human-review controls never self-modify.
