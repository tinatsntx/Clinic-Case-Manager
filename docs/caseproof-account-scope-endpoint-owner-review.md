# CaseProof Account-Scope Endpoint Owner Review

Generated: 2026-06-19

Status: pending owner approval. This document does not approve implementation. It records the future approval gate for a read-only internal CaseProof account-scope endpoint.

## Proposed Future Slice

The proposed future implementation would add an internal read-only endpoint for an authenticated actor to list only their available CaseProof account scopes. The proposed route name is:

```http
GET /v1/caseproof/account-scopes
```

The implementation must remain read-only and return only:

- `accountId`
- `accountKind`
- `userId`
- `membershipRole`

It must use the existing actor/user ID, call only read-only account store methods, exclude inactive or deleted rows, fail closed on duplicate or ambiguous memberships, and preserve Tina's VA account separation.

## Non-Approval Boundaries

This owner-review package does not approve:

- runtime routes;
- route registration;
- endpoint handlers;
- auth integration changes;
- UI or account switching UI;
- automatic active-account switching;
- account creation, account updates, account deletes, or seed data;
- writes of any kind;
- lab directory exposure;
- lab routing;
- case packet exposure;
- missing-info draft exposure;
- PHI, patient data, case data, notes, OCR, photos, attachments, AI output, or raw row exposure;
- public or no-login links;
- external lab exchange;
- uploads or storage;
- AI/model calls;
- production flag enablement;
- additional SQL migrations;
- production PHI behavior.

## Owner Checklist

Tina must approve every item before implementation:

- [ ] Approve implementing a read-only internal account-scope endpoint?
- [ ] Confirm endpoint returns only `accountId`, `accountKind`, `userId`, and `membershipRole`?
- [ ] Confirm no account switching UI in the implementation slice?
- [ ] Confirm no writes, creates, updates, deletes, or seeds?
- [ ] Confirm no lab directory, case packet, PHI, attachment, AI, or routing data?
- [ ] Confirm `CASEPROOF_ACCOUNTS_ENABLED` stays false in production/PHI gates?
- [ ] Confirm Tina's VA account separation remains the top invariant?

## Required Approval Phrase

Implementation may begin only after Tina provides this exact phrase:

```text
Approved: implement the read-only internal CaseProof account-scope endpoint.
```

Approval of this endpoint would not approve UI account switching, case authorization changes, lab exchange, AI runtime behavior, public links, attachments, production flag enablement, or production PHI use. Those require separate owner-approved slices.
