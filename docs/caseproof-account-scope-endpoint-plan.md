# CaseProof Account-Scope Endpoint Plan

Generated: 2026-06-19

Status: approved and implemented as a disabled-by-default read-only internal endpoint. This slice adds exactly one backend endpoint, `GET /v1/caseproof/account-scopes`, behind `CASEPROOF_ACCOUNTS_ENABLED`; it does not add UI, account switching, writes, seed data, production flag enablement, public links, external lab exchange, uploads/storage, AI/model calls, additional migrations, or PHI behavior.

## Endpoint Purpose

The endpoint lets an authenticated internal user see the CaseProof account scopes available to their existing actor/user ID. It returns only minimized account-scope fields:

```ts
accountId
accountKind
userId
membershipRole
```

It must not expose display names as identity, cross-account data, lab routing, case packets, missing-info drafts, PHI, patient data, case data, notes, OCR, photos, attachments, AI output, or raw database rows.

Account ID is the boundary. Display name is never identity.

## Implemented Endpoint Shape

The route is:

```http
GET /v1/caseproof/account-scopes
```

The response contains only minimized account-scope fields:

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

## Required Runtime Behavior

The implementation must:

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

This endpoint implementation does not approve or implement:

- additional runtime routes beyond `GET /v1/caseproof/account-scopes`;
- route registration beyond this disabled internal endpoint;
- endpoint handlers beyond this read-only scope list;
- auth integration changes beyond the existing actor gate;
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

## Implementation Tests

The implementation slice includes tests proving:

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
- query/body account IDs and user IDs are ignored;
- unsupported POST/PUT/PATCH/DELETE methods do not reach the store;
- account ID path segments do not exist for cross-account lookup;
- response objects contain exactly `accountId`, `accountKind`, `userId`, and `membershipRole`;
- the only approved web API client method is the no-parameter read-only `listCaseProofAccountScopes` method used by the separate Settings display slice;
- no writes occur;
- production preflight and PHI gates still require the flag to remain false until an owner window exists.

## Owner-Review Checkpoint

Tina explicitly approved this endpoint implementation slice with the required phrase on 2026-06-19.

Owner checklist satisfied for this slice:

- [x] Approve implementing a read-only internal account-scope endpoint?
- [x] Confirm endpoint returns only `accountId`, `accountKind`, `userId`, and `membershipRole`?
- [x] Confirm no account switching UI in the implementation slice?
- [x] Confirm no writes, creates, updates, deletes, or seeds?
- [x] Confirm no lab directory, case packet, PHI, attachment, AI, or routing data?
- [x] Confirm `CASEPROOF_ACCOUNTS_ENABLED` stays false in production/PHI gates?
- [x] Confirm Tina's VA account separation remains the top invariant?

Exact approval phrase required before implementation:

```text
Approved: implement the read-only internal CaseProof account-scope endpoint.
```

## Static Guard

`sync-backend/tests/caseproofAccountScopeEndpointPlanDocs.test.ts` proves this remains a narrow endpoint slice. It verifies the planning docs exist, response fields are minimized, disabled-flag behavior is documented, the exact approval phrase is recorded, the approved runtime account-scope endpoint exists only in the backend route plus the separately approved read-only web client/App handoff, and no web route, account switching UI, write, production flag enablement, or PHI behavior is added.

`sync-backend/tests/caseproofAccountScopesEndpointStaticBoundary.test.ts` hardens the same boundary by proving the backend route is GET-only, path-parameter-free, actor-ID-only, response-minimized, connected only to the approved read-only web client/Settings display, and still blocked by production preflight and PHI gates.
