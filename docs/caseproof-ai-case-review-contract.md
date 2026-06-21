# CaseProof AI Case Review Contract

Generated: 2026-06-18
Status: pure TypeScript contract and tests only. No routes, UI, migrations, model calls, uploads, storage, file parsing, OCR execution, external sharing, or production PHI behavior are implemented.

## Purpose

This contract describes future AI-assisted completeness review for CaseProof case packets. The intended use is operational assistance:

- review a case packet before it is sent or shipped;
- review a photo category for a physical case being shipped or received;
- review incoming CaseProof Dental lab packets for missing information;
- prepare a human-review queue for missing-info follow-up.

AI can suggest whether expected evidence appears present, appears missing, unclear, not applicable, or not reviewed. It cannot approve, diagnose, treatment plan, judge clinical acceptability, perform shade matching, or make final lab decisions.

## Implemented Contract

The backend now has a pure contract module at `sync-backend/src/platform/aiCasePacketReview.ts`.

It defines:

- `AiCaseReviewContext`
- `AiEvidenceCategory`
- `AiEvidencePresence`
- `AiReviewConfidenceBand`
- `AiCaseReviewStatus`
- metadata-only input manifests
- metadata-only evidence expectations
- metadata-only available-evidence records
- draft observation records
- conservative validation and evaluation helpers
- controlled observation reason codes

The supported review contexts are:

- `pre_ship_review`
- `receive_review`
- `lab_intake_review`
- `missing_info_followup_review`

## Metadata-Only Manifests

`AiCaseReviewInputManifest` describes what a future review would inspect. It intentionally does not carry real files, image bytes, OCR text, attachment names, storage references, raw prompt text, or PHI payloads.

Every manifest and available-evidence record must declare:

```text
payloadIncluded: false
```

The validator blocks known payload fields such as `imageBase64`, `ocr_text`, `rawText`, `fileBytes`, `fileData`, and `storageRef`.

Labels are controlled `labelCode` values, not free-form text. Runtime implementations must map those codes to generic UI copy and must not accept patient identifiers, raw OCR snippets, file references, URLs, contact details, clinical claims, or approval language as labels.

## Observation Boundary

AI observations are metadata-only. They carry:

- an expected requirement key;
- an evidence category;
- a presence status;
- a confidence band;
- a controlled `reasonCode`.

They do not carry free-form AI explanations. Runtime implementations must not add raw model text, OCR text, extracted patient details, attachment names, URLs, storage references, or clinical reasoning to the observation result.

An `appears_present` observation only counts when the manifest also lists available metadata for the same evidence category. If the category is not present in `availableEvidence`, the result stays `insufficient_evidence` with an `ungrounded_observation` issue.

Duplicate observations for the same requirement/evidence pair and observations that do not match the manifest expectations fail closed as `blocked_by_policy`.

## Human Review Boundary

All results are draft-only completeness assistance:

- `humanReviewRequired: true`
- `autonomousApprovalAllowed: false`
- `clinicalDecisionAllowed: false`
- `payloadIncluded: false`

A result with no missing evidence is only `requires_human_review`. It is not approved for production, shipping, receiving, or lab intake.

## Confidence Boundary

Confidence is represented as bands:

- `high`
- `medium`
- `low`
- `not_applicable`

Low-confidence `appears_present` observations are normalized to `unclear`. This keeps weak AI output from acting like confirmation.

Required evidence marked `not_applicable`, `not_reviewed`, or `unclear` remains insufficient until a human resolves it. The structured issue code distinguishes the workflow reason so future queues can separate missing content from pending human confirmation.

## Evidence Boundary

The contract supports operational evidence categories:

- case packet scalar fields
- Rx document
- case photo
- shade, stump shade, and prep photos
- bite and opposing records
- scan or impression
- implant parts and implant labels or packages
- shipping or handoff photo
- human confirmation

These are category labels only. This slice does not define attachment storage or transport.

## What Is Intentionally Not Implemented

This slice does not add:

- AI proxy calls;
- model/provider configuration;
- file or photo upload;
- image storage;
- attachment tables;
- OCR execution;
- routes;
- UI;
- database migrations;
- feature flags;
- email, SMS, or external lab sending;
- production PHI behavior.

Slice 84 adds a separate pure CaseProof AI runtime gate in `sync-backend/src/platform/caseProofAiRuntimeGate.ts` with boundary proof in `sync-backend/tests/caseproofAiRuntimeGateBoundary.test.ts`. That gate is metadata-only and non-invocation: it does not call the existing CDL AI extraction relay, does not call ai-proxy, does not build prompts, does not store prompts/responses/results, does not add routes or UI, and does not enable PHI behavior. Existing CDL import AI extraction remains a separate non-CaseProof surface.

## Future Runtime Gates

Before any runtime AI case review can run on real cases, the project needs owner approval plus:

- PHI gate and retention policy;
- completed attachment/photo contract;
- completed pure AI runtime gate;
- storage/access policy;
- audit and redaction policy;
- model/provider policy;
- BAA/vendor posture;
- human-review UI;
- rollback plan;
- synthetic smoke tests.

Until those gates exist, this module remains an unwired contract.
