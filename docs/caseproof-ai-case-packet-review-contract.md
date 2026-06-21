# CaseProof AI Case Packet Review Contract

Generated: 2026-06-18
Status: contract-first planning note, superseded for current implementation by `docs/caseproof-ai-case-review-contract.md` and the pure `aiCasePacketReview` module. No routes, flags, model calls, uploads, storage, or real-case AI review exist.

## Purpose

AI case-packet review is a human-reviewed operational assistant that helps staff identify whether expected case information and case-packet evidence appear present, missing, unclear, or mismatched before shipping, sending, receiving, or accepting a dental lab case.

This is a major product differentiator, but it must be implemented carefully.

## Non-goals

AI case-packet review must not:

- diagnose;
- treatment plan;
- judge clinical acceptability;
- replace dentist/lab professional judgment;
- guarantee shade accuracy;
- guarantee impression/scan clinical quality;
- identify implant components with final authority;
- automatically block or approve a case without human confirmation;
- write raw AI payloads, OCR dumps, or photos to logs/docs/tests.

## Review modes

### Send review

Used by a doctor office before sending/shipping a case.

Goal: catch missing or unclear required items before the case leaves the office.

Examples:

- case slip/Rx visible;
- provider/dentist visible;
- patient/case identifier visible;
- tooth number visible;
- product/material/case type visible;
- shade visible;
- requested return date visible;
- expected image/file/object categories appear present.

### Receive review

Used by a doctor office when a case returns from a lab.

Goal: compare expected returned case against visible returned items.

Examples:

- returned case packet appears to match expected case;
- prosthesis/restoration appears present;
- paperwork appears present;
- returned implant part/screw/analog category appears present or unclear;
- wrong-case risk flagged for human review.

### Lab intake review

Future intended use by a CaseProof lab before accepting a case for production.

Goal: block incomplete cases and request missing information with structured evidence.

Examples:

- submitted case has required fields;
- required photos/files appear attached;
- scan/impression/bite/opposing evidence appears present or unclear;
- implant case has required implant system/platform/screw-retained fields.

## Requirement statuses

```ts
type RequirementReviewStatus =
  | "present"
  | "missing"
  | "unclear"
  | "waived"
  | "not_applicable";
```

Rules:

- AI may suggest `present`, `missing`, `unclear`, or `not_applicable`.
- Only a human can finalize `waived`.
- Low confidence should become `unclear`, not `present`.
- Any `missing` or `unclear` required item should prevent automatic ready/accept status until human confirmation.

## Case requirement template

```ts
interface CaseRequirementTemplateRecord {
  id: string;
  organizationId: string;
  caseTypeKey: string;
  displayName: string;
  requirementKeys: string[];
  createdAt: string;
  updatedAt: string;
}
```

Initial templates:

### Single crown

Required examples:

- patient/case identifier;
- dentist/provider;
- tooth number;
- product/material;
- shade;
- requested return date;
- scan/impression evidence;
- opposing/bite evidence if configured by lab.

### Bridge

Required examples:

- patient/case identifier;
- dentist/provider;
- abutment/pontic teeth;
- product/material;
- shade;
- requested return date;
- scan/impression evidence;
- opposing/bite evidence.

### Implant crown

Required examples:

- patient/case identifier;
- dentist/provider;
- tooth/site;
- product/material;
- shade;
- implant system;
- platform/connection;
- screw-retained vs cement-retained;
- scanbody/impression coping evidence;
- opposing/bite evidence;
- requested return date.

## Evidence model

```ts
type CasePacketEvidenceKind =
  | "case_slip_photo"
  | "whole_packet_photo"
  | "rx_file"
  | "shade_photo"
  | "prep_photo"
  | "stump_shade_photo"
  | "scan_file_reference"
  | "impression_photo"
  | "bite_photo"
  | "opposing_photo"
  | "implant_part_photo"
  | "return_packet_photo"
  | "other";

interface CasePacketEvidenceRecord {
  id: string;
  casePacketId: string;
  kind: CasePacketEvidenceKind;
  storageRef: string | null;
  localOnlyRef: string | null;
  capturedAt: string;
  capturedByUserId: string | null;
  safeLabel: string;
}
```

Rules:

- Initial synthetic/prototype evidence can be local-only.
- Real photo/file upload requires owner-approved PHI posture.
- Logs must not contain `storageRef`, raw OCR text, raw AI prompts, or image payloads.

## AI review run model

```ts
interface AIReviewRunRecord {
  id: string;
  casePacketId: string;
  organizationId: string;
  mode: "send" | "receive" | "lab_intake";
  status: "draft" | "running" | "completed" | "failed" | "human_finalized";
  modelProvider: string;
  modelNameSafeLabel: string;
  startedAt: string;
  completedAt: string | null;
  finalizedAt: string | null;
  finalizedByUserId: string | null;
}
```

## Observation model

```ts
interface AIObservationRecord {
  id: string;
  reviewRunId: string;
  evidenceId: string | null;
  observationKey: string;
  displayLabel: string;
  suggestedStatus: RequirementReviewStatus;
  confidence: number;
  safeExplanation: string;
}
```

Rules:

- `safeExplanation` must not quote patient identifiers or raw OCR dumps.
- Store concise operational labels only.
- Any explanation with sensitive extracted text must be blocked or redacted.

## Requirement review result

```ts
interface RequirementReviewResultRecord {
  id: string;
  reviewRunId: string;
  requirementKey: string;
  aiSuggestedStatus: RequirementReviewStatus;
  aiConfidence: number;
  humanFinalStatus: RequirementReviewStatus | null;
  humanOverrideReason: string | null;
  finalizedByUserId: string | null;
  finalizedAt: string | null;
}
```

Rules:

- Human final status is required before the review affects case readiness.
- Human override reason should be structured where possible, not free text.
- Free-text override notes are PHI-risk and should be delayed until storage/logging policy is approved.

## AI prompt boundary

The model should be asked to observe visible evidence and map it to requirements.

Allowed phrasing:

- "Identify whether the expected packet item appears present, missing, or unclear."
- "Return confidence and a concise safe reason."
- "Do not diagnose, judge clinical acceptability, or make treatment recommendations."
- "Do not include patient identifiers in explanations."

Disallowed phrasing:

- "Approve this case for production."
- "Diagnose whether the crown will fit."
- "Determine if the shade is correct."
- "Determine if the implant component is clinically correct."
- "Quote all extracted text from the image."

## Feature flags

These are historical placeholder names from the early Slice 10+ planning ladder only. They are not implemented flags in the current CaseProof contract ladder, no routes exist for them, and Slice 84's pure AI runtime gate does not add config parsing, model invocation, prompt relay, prompt/response/result storage, or CaseProof AI runtime behavior.

```text
AI_CASE_PACKET_REVIEW_ENABLED=false
AI_CASE_PACKET_REVIEW_SYNTHETIC_ONLY=true
CASE_PACKET_ATTACHMENTS_ENABLED=false
```

Routes should 404 when disabled.

## MVP sequence

### Step 1 — deterministic checklist

No AI. Generate requirements based on case type/lab template and let user mark present/missing/waived.

### Step 2 — case slip extraction upgrade

Use existing AI extraction patterns to prefill or check known text fields from a case-slip photo.

Suggested fields:

- patient/case identifier;
- doctor/provider;
- product/material;
- case type;
- tooth;
- shade;
- requested return date;
- lab name.

### Step 3 — packet photo observation

Use synthetic whole-packet photos to ask AI for object/category observations.

Examples:

- Rx visible;
- model/impression visible;
- bite record visible;
- shade tab/photo visible;
- implant part category visible;
- unclear due to blur/lighting.

### Step 4 — human finalization

AI suggestions do not change readiness until user confirms.

### Step 5 — connected-lab use

Future CaseProof labs can send missing-info requests based on finalized review results after the connected-lab runtime gate is separately approved and implemented.

## Test fixtures

Use only synthetic images or mocked AI responses.

Required tests:

- low confidence maps to `unclear`;
- AI cannot finalize `waived`;
- missing required item blocks ready status until human override;
- human override records actor/time/status;
- raw OCR/image payload is not logged;
- disabled feature flag returns 404;
- VA account cannot use external AI review unless owner gate explicitly allows.

## Safety checklist before real cases

Before real cases:

- owner approval recorded;
- PHI production preflight updated;
- vendor/BAA posture recorded;
- retention policy recorded;
- payload logging reviewed;
- image storage/access control reviewed;
- rollback owner named;
- pilot scope limited;
- users trained that AI is an assistant, not a final authority.
