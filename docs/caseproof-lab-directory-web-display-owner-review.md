# CaseProof Lab Directory Web Display Owner Review

Generated: 2026-06-19

Status: owner-review checkpoint only. No approval is recorded in this document. This document records the approval boundary for a future read-only web display of CaseProof lab-directory entries.

## Future Slice Under Review

The future slice would add a read-only web display, likely at:

```text
Settings -> CaseProof lab directory
```

It would consume only the minimized `CaseProofLabDirectoryApiDto` shape from the approved disabled-by-default internal API routes. The web client/display layer and any client-side active-account behavior remain unapproved and unimplemented.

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

- [ ] Approve read-only web lab directory display?
- [ ] Confirm no create/update/delete/invite/verify behavior?
- [ ] Confirm no send-to-lab or lab exchange behavior?
- [ ] Confirm no case packets, missing-info drafts, routing decisions, or PHI?
- [ ] Confirm no account IDs or raw DB rows in the UI?
- [ ] Confirm display name is not identity?
- [ ] Confirm seamlessExchangeEligible is not approval to send?
- [ ] Confirm no active-account inference, first-account default, query-param account selection, or stored selected account?
- [ ] Confirm no production flag enablement?

## Required Future Approval Phrase

Future implementation is blocked until Tina says exactly:

```text
Approved: implement the read-only web CaseProof lab directory display.
```

Approval by reference to this document, a checkbox, or a broad "continue" message is not enough for implementation.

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
