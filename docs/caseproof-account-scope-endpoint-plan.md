# CaseProof Account-Scope Endpoint Plan

Generated: 2026-06-19

Status: owner-review planning and static guard only. This document proposes a future read-only internal endpoint for account scopes, but this slice does not implement the endpoint, route registration, endpoint handlers, auth integration changes, UI, account switching, writes, seed data, production flag enablement, public links, external lab exchange, uploads/storage, AI/model calls, additional migrations, or PHI behavior.

## Future Endpoint Purpose

The future endpoint would let an authenticated internal user see the CaseProof account scopes available to their existing actor/user ID. It is intended to return only minimized account-scope fields:

```ts
accountId
accountKind
userId
membershipRole
```

It must not expose display names as identity, cross-account data, lab routing, case packets, missing-info drafts, PHI, patient data, case data, notes, OCR, photos, attachments, AI output, or raw database rows.

Account ID is the boundary. Display name is never identity.

## Proposed Endpoint Shape

The proposed route name is documentation only and must not be implemented in this slice:

```http
GET /v1/caseproof/account-scopes
```

The final route name may change in a later owner-approved implementation plan. Any future response must contain only minimized account-scope fields:

```json
{
  "scopes": [
    {
      "accountId": "acct_synthetic_va",
      "accountKind": "va_clinic",
      "userId": "user_synthetic",
      "membershipRole": "operator"
    }
  ]
}
```

No display name, lab label, patient identifier, case identifier, routing decision, packet detail, attachment metadata, AI evidence, or raw row field may be included in the response.

## Required Future Runtime Behavior

A future implementation must:

- require an authenticated actor;
- use the existing actor/user ID;
- call only read-only account store methods;
- return only active non-deleted account memberships;
- fail closed on duplicate or ambiguous memberships;
- preserve VA, doctor-office, dental-lab, demo, and platform-admin separation;
- never infer identity or permission from display name;
- never include PHI, patient data, case data, lab packets, notes, OCR, photos, attachments, AI output, or raw rows;
- remain behind `CASEPROOF_ACCOUNTS_ENABLED`;
- remain blocked in production preflight and PHI gates until a separate owner-approved production window exists.

## Explicit Non-Goals

This endpoint plan does not approve or implement:

- runtime routes;
- route registration;
- endpoint handlers;
- auth integration changes;
- UI or account switching UI;
- automatic active-account switching;
- case access authorization;
- account creation or updates;
- account writes, creates, updates, deletes, or seeds;
- lab directory exposure;
- lab routing;
- case packet exposure;
- missing-info draft exposure;
- sending anything to labs;
- public or no-login links;
- file, photo, upload, or storage handling;
- AI/model calls;
- production flag enablement;
- production PHI use;
- additional SQL migrations.

## Required Future Tests

A future implementation slice must include tests proving:

- 404 or disabled behavior when `CASEPROOF_ACCOUNTS_ENABLED=false`;
- unauthenticated requests are rejected;
- responses return only scopes for the actor user ID;
- deleted accounts are excluded;
- deleted memberships are excluded;
- inactive accounts are excluded;
- account-kind mismatches are excluded;
- synthetic mismatches are excluded;
- duplicate or ambiguous memberships fail closed;
- a user with VA, doctor-office, and dental-lab memberships receives separate scopes;
- no display names are returned;
- no PHI or payload fields are returned;
- no writes occur;
- production preflight and PHI gates still require the flag to remain false until an owner window exists.

## Owner-Review Checkpoint

Do not implement this endpoint until Tina explicitly approves the implementation slice.

Required owner checklist before implementation:

- [ ] Approve implementing a read-only internal account-scope endpoint?
- [ ] Confirm endpoint returns only `accountId`, `accountKind`, `userId`, and `membershipRole`?
- [ ] Confirm no account switching UI in the implementation slice?
- [ ] Confirm no writes, creates, updates, deletes, or seeds?
- [ ] Confirm no lab directory, case packet, PHI, attachment, AI, or routing data?
- [ ] Confirm `CASEPROOF_ACCOUNTS_ENABLED` stays false in production/PHI gates?
- [ ] Confirm Tina's VA account separation remains the top invariant?

Exact approval phrase required before implementation:

```text
Approved: implement the read-only internal CaseProof account-scope endpoint.
```

## Static Guard

`sync-backend/tests/caseproofAccountScopeEndpointPlanDocs.test.ts` proves this remains a docs and static-test slice. It verifies the planning docs exist, response fields are minimized, disabled-flag behavior is documented, the exact approval phrase is recorded, and no runtime account-scope endpoint exists in targeted backend route/app files or the web API client.
