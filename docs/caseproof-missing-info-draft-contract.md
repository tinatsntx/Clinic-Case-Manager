# CaseProof Missing-Info Draft Contract

Generated: 2026-06-18
Status: pure contract and test-backed helper. No runtime routes, migrations, UI, messaging, uploads, AI execution, public links, or production PHI behavior are implied.

## Why The Draft Exists

CaseProof Dental will need a structured way for labs to tell a clinic what is missing before a case can move forward. This slice creates only the draft contract:

```text
CasePacket + CaseProof requirement template -> review result -> missing-info draft
```

The draft sends nothing, stores nothing, and is not exposed at runtime.

## What The Review Helper Does

- Validates the packet through the existing `CasePacket` contract.
- Applies a selected CaseProof requirement template.
- Produces deterministic missing requirement issues.
- Separates completeness from exchange eligibility.
- Reports routing/manual policy separately from account-scope blocks while final `exchangeEligible` and `manualPacketAllowed` stay fail-closed when scope is blocked.
- Builds a deterministic draft-only missing-info message when required information is missing.
- Always records that human review is required.

## Completeness Is Not Approval

A packet with no missing required information is only `ready_for_human_review`. It is not approved for production, not accepted by a lab, and not eligible for automatic action without a human decision.

## Exchange Eligibility Is Separate

Exchange eligibility answers whether the packet can use future CaseProof-to-CaseProof routing. Completeness answers whether required information appears present or waived.

Both can differ:

- an unmanaged lab packet can be complete but not exchange eligible;
- a CaseProof lab packet can be exchange eligible but incomplete;
- a VA packet remains conservative unless explicit policy approval allows external exchange.

## Draft Object

`MissingInfoRequestDraft` is deterministic and draft-only:

- `draftId`
- `packetId`
- `templateKey`
- `targetLabId`
- `sourceAccountId`
- `missingRequirementKeys`
- `recommendedRequirementKeys`
- `messagePreview`
- `createdBy: system_draft`
- `sendState: draft_only`

No randomness is required unless a future caller passes a specific draft ID.

## Message Preview Boundary

The safe preview is generic:

```text
Staff review is required before lab review can continue. This case is missing required information: tooth number, shade, requested return date.
```

It must not contain:

- free-text notes;
- OCR text;
- attachment names;
- image references;
- raw payloads;
- patient full name expansion;
- contact details;
- blaming language.

## What Is Intentionally Not Implemented

This slice does not add:

- email, SMS, or portal messaging;
- public or no-login links;
- external lab sending;
- routes or services;
- database migrations;
- UI;
- file/photo upload;
- image storage;
- AI review execution;
- production PHI handling.

## Future AI Boundary

Future AI may suggest evidence observations for operational completeness, such as whether a required packet item appears present, missing, or unclear. AI must not approve production, diagnose, treatment plan, judge clinical acceptability, or act without human confirmation.

## Future Lab Workflow

When runtime work is eventually approved, this draft can support a CaseProof Dental missing-info hold:

1. lab reviews an incoming packet;
2. deterministic template issues identify missing keys;
3. staff reviews the draft;
4. staff sends an approved request through an authenticated, audited channel;
5. clinic responds with structured information or a human-approved waiver.

That future workflow must preserve account isolation, PHI minimization, explicit human action, and disabled-by-default rollout gates.
