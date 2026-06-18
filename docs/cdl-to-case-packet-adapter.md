# CDL To Case Packet Adapter

Generated: 2026-06-18
Status: pure adapter contract. No runtime routes, migrations, UI, public links, uploads, AI execution, or production PHI behavior are implied.

## Why This Adapter Exists

Current Clinic Case Manager workflows already use CDL case records as the first-class backend shape for case tracking. CaseProof Platform needs a neutral `CasePacket` contract for future any-lab routing and CaseProof Dental exchange.

The adapter bridges those models without renaming or refactoring the existing CDL runtime surface.

## Why CDL Runtime Names Stay Put

The current `CDLCaseRecord` / `CDLCaseLog` names remain stable because they are already used by sync, reporting, web UI, iOS sync, tests, and production rehearsal evidence. Renaming those models would create unnecessary risk before the platform exchange contracts are proven.

Instead, new CaseProof behavior should evolve through explicit adapter layers:

```text
CDLCaseRecord -> buildCasePacketFromCDLCase(...) -> CasePacket
```

The adapter is currently unwired. It is imported by tests only.

## Field Mapping

| Current CDL field | CaseProof adapter mapping | Notes |
|---|---|---|
| `id` | `packetId = cdl:<id>` and source metadata `sourceRecordId` | Keeps source identity without renaming the source model. |
| `providerName` | `providerName` | Blank values become a safe placeholder and a missing requirement issue. |
| `patientIdentifier` | `patientDisplayKey` | Do not expand to full name or other patient demographics. |
| `caseType` | `caseType` | If missing, adapter uses a safe placeholder and records a missing requirement issue. |
| `product` | `product` | Also helps satisfy the `case_type_or_product` requirement. |
| `tooth` | `tooth` | Missing values create a structured requirement issue. |
| `shade` | `shade` | Required only for shade-bearing restorative work. |
| `requestedReturnDate` | `requestedReturnDate` | Missing values create a structured requirement issue. |
| `doctorCaseId` | `doctorCaseId` | Missing values create a structured requirement issue. |
| `labName` | source metadata `labDisplayName` only | This is never a trusted CaseProof lab identity. |
| `digitalCase` | source metadata | Safe routing context only. |
| `deliveryMode` | source metadata | Safe routing context only. |
| `needsReview` | source metadata plus review signal | Does not auto-block or auto-approve anything. |

## Fields Intentionally Not Mapped

The adapter does not map or invent:

- free-text notes;
- OCR text;
- raw payloads;
- image data;
- attachments;
- patient full name expansion;
- date of birth;
- phone or email;
- credentialed URLs;
- AI prompts or raw AI responses.

## PHI Minimization Rules

- Use the existing `patientIdentifier` display key only.
- Treat `labName` as a display label, not identity proof.
- Do not add photos, attachments, OCR dumps, or raw payloads.
- Do not log or persist adapter results outside explicit future runtime work.
- Keep future CaseProof lab exchange gated by verified lab identity plus account scope.

## Future Fields Needed For CaseProof Dental

Future CaseProof Dental and AI completeness work will need explicit contracts before runtime use:

- stump shade;
- prep photos;
- bite record;
- opposing model/scan;
- scan or impression evidence;
- implant system;
- implant platform or connection;
- screw-retained vs cement-retained;
- implant part verification;
- return packet evidence;
- remake or rework root-cause events.

Those are not introduced by this adapter slice.
