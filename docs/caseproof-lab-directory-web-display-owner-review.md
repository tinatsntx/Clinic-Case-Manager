# CaseProof Lab Directory Web Display Owner Review

Generated: 2026-06-19

Status: owner-approved read-only web display checkpoint. Tina provided the exact approval phrase for the read-only web display/client slice. This document records the approval boundary for the implemented read-only web display of CaseProof lab-directory entries.

## Approved Slice

The approved slice adds a read-only web display at:

```text
Settings -> CaseProof lab directory
```

It consumes only the minimized `CaseProofLabDirectoryApiDto` shape from the approved disabled-by-default internal API routes. Client-side active-account behavior remains unapproved and unimplemented; backend account scope remains server-derived.

Allowed future display fields:

```ts
id
entryKind
displayName
connectionStatus
caseProofVerificationStatus
manualPacketAllowed
seamlessExchangeEligible
synthetic
```

Forbidden future display fields include account IDs, raw DB rows, case packets, missing-info drafts, routing decisions, patient data, case data, attachments, OCR, AI output, notes, payloads, credentialed URLs, and PHI.

## Owner Checklist

- [x] Approve read-only web lab directory display?
- [x] Confirm no create/update/delete/invite/verify behavior?
- [x] Confirm no send-to-lab or lab exchange behavior?
- [x] Confirm no case packets, missing-info drafts, routing decisions, or PHI?
- [x] Confirm no account IDs or raw DB rows in the UI?
- [x] Confirm display name is not identity?
- [x] Confirm seamlessExchangeEligible is not approval to send?
- [x] Confirm no active-account inference, first-account default, query-param account selection, or stored selected account?
- [x] Confirm no production flag enablement?

## Approval Phrase

Implementation was approved when Tina said exactly:

```text
Approved: implement the read-only web CaseProof lab directory display.
```

Approval by reference to this document, a checkbox, or a broad "continue" message would not have been enough for implementation.

## Separate Blockers

This owner-review package does not approve:

- SQL migration `019_caseproof_lab_directory.sql`;
- Postgres lab-directory store implementation;
- new or changed backend lab-directory API route behavior beyond the approved disabled read-only routes;
- web API client method implementation;
- runtime route registration;
- account switching or active-account persistence;
- auth integration changes;
- create, update, delete, invite, verify, send, or exchange behavior;
- production flag enablement;
- public or no-login links;
- uploads/storage;
- AI/model calls;
- case packet, missing-info, or routing-decision tables;
- PHI behavior.

Those remain separate approval gates.
