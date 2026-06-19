# CaseProof Account-Scope Endpoint Owner Review

Generated: 2026-06-19

Status: approved for the narrow implementation slice. Tina provided the exact approval phrase on 2026-06-19, and this document records the boundary for the disabled-by-default read-only internal CaseProof account-scope endpoint.

## Approved Slice

The approved implementation adds an internal read-only endpoint for an authenticated actor to list only their available CaseProof account scopes. The route name is:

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

- additional runtime routes beyond `GET /v1/caseproof/account-scopes`;
- route registration beyond this disabled internal endpoint;
- endpoint handlers beyond this read-only scope list;
- auth integration changes beyond the existing actor gate;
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

Tina approved every item for this slice:

- [x] Approve implementing a read-only internal account-scope endpoint?
- [x] Confirm endpoint returns only `accountId`, `accountKind`, `userId`, and `membershipRole`?
- [x] Confirm no account switching UI in the implementation slice?
- [x] Confirm no writes, creates, updates, deletes, or seeds?
- [x] Confirm no lab directory, case packet, PHI, attachment, AI, or routing data?
- [x] Confirm `CASEPROOF_ACCOUNTS_ENABLED` stays false in production/PHI gates?
- [x] Confirm Tina's VA account separation remains the top invariant?

## Required Approval Phrase

Tina provided this exact phrase before implementation:

```text
Approved: implement the read-only internal CaseProof account-scope endpoint.
```

Approval of this endpoint would not approve UI account switching, case authorization changes, lab exchange, AI runtime behavior, public links, attachments, production flag enablement, or production PHI use. Those require separate owner-approved slices.
