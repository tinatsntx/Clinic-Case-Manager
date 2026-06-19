# CaseProof Web Account-Scope Display Plan

Generated: 2026-06-19

Status: approved implementation complete. This document records the narrow read-only web display for available CaseProof account scopes returned by the existing disabled backend endpoint, `GET /v1/caseproof/account-scopes`. It implements only a Settings display plus a no-parameter web API client method. It does not implement an account switcher, active-account state, backend route, auth behavior, write path, seed data, production flag enablement, or PHI behavior.

## Implemented Surface Purpose

The web surface is a read-only display of the current authenticated user's available CaseProof account scopes. It exists only to let the user inspect which scopes the backend says are available.

It may show only:

```ts
accountId
accountKind
userId
membershipRole
```

It must not show or infer:

```text
displayName
patient data
case data
lab data
case packets
missing-info drafts
routing decisions
attachments
OCR
AI results
raw DB rows
```

The display must never use account display labels as identity proof. Account ID, account kind, and membership role are descriptive scope fields only until a later account-scoped authorization design is approved.

## Not An Account Switcher

This display is not account switching; it is a read-only view of backend-returned account scopes.

It must not:

- set an active account;
- expose an account switcher;
- persist account choice;
- filter cases by account;
- authorize case access;
- change backend behavior;
- create account-scoped routes.

No local storage, session storage, URL parameter, query parameter, hidden field, route state, or browser cache may persist an account-scope selection in this planned display.

## Implemented UX

The approved implementation uses:

```text
Settings -> CaseProof account scopes
```

No new route, page, navigation item, account selector, hidden field, or account-choice control is added. When the endpoint returns 404 or 403, no CaseProof account-scope display is rendered. When the endpoint returns an empty array, Settings shows an empty state without creating account state.

## Web API Client Contract

The approved web integration adds a client method shaped like:

```ts
listCaseProofAccountScopes(): Promise<
  Array<{
    accountId: string;
    accountKind: string;
    userId: string;
    membershipRole: string;
  }> | null
>;
```

The client does not accept `userId`, `accountId`, account-kind, role, or display-name parameters. It must rely on the backend-authenticated actor only.

## Implementation Tests

The implementation slice adds tests proving:

- no display when the endpoint is disabled or returns 404;
- no crash when the scopes array is empty;
- response fields are minimized to `accountId`, `accountKind`, `userId`, and `membershipRole`;
- no display names are rendered;
- no account switching side effect occurs;
- no local storage or session storage account selection is written;
- no case, lab, packet, attachment, OCR, AI, raw-row, or PHI data is rendered;
- a user with VA, doctor-office, and dental-lab scopes sees separate entries;
- the web client sends no `userId` or `accountId` query parameters;
- production preflight and PHI gates still require `CASEPROOF_ACCOUNTS_ENABLED=false`.

## Account Separation Requirements

- Tina's VA account scope must remain separate from doctor-office, dental-lab, demo, and commercial account scopes.
- A user may have multiple memberships, but the display must not merge or normalize account IDs together.
- Demo/synthetic and production-style memberships must remain visibly distinct only through backend-approved scope fields.
- Account display labels, lab labels, patient identifiers, case identifiers, and packet labels must never become permission input.

## Explicit Non-Goals

This implementation does not approve or implement:

- additional web UI beyond the Settings read-only scope display;
- additional web API client methods;
- account switcher;
- active-account state or persistence;
- local storage or session storage account selection;
- backend changes;
- routes;
- auth changes;
- writes or account creation;
- seeds;
- production flag enablement;
- public or no-login links;
- lab exchange;
- case packet access;
- lab directory access;
- uploads or storage;
- AI/model calls;
- migrations;
- PHI behavior.

## Owner-Review Checkpoint

Tina approved the implementation in Codex on 2026-06-19 with the Slice 26 instruction:

```text
Slice 26: implement the read-only web CaseProof account-scope display
```

The original exact owner-gate phrase remains recorded:

```text
Approved: implement the read-only web CaseProof account-scope display.
```

Required checklist:

- [x] Approve adding a read-only web account-scope display?
- [x] Confirm this is not account switching?
- [x] Confirm no active-account state or persistence?
- [x] Confirm no case/lab/packet/PHI data?
- [x] Confirm no writes or account creation?
- [x] Confirm no production flag enablement?
- [x] Confirm Tina's VA account separation remains the top invariant?

## Static Guard

`sync-backend/tests/caseproofWebAccountScopeDisplayPlanDocs.test.ts` proves this remains a narrow read-only implementation. It verifies the docs exist, the display is read-only and not account switching, the only rendered fields are `accountId`, `accountKind`, `userId`, and `membershipRole`, denylisted display/payload/PHI data is excluded, the owner approval record is present, the web API client method has no user/account parameters, the Settings UI is the only web display surface, no web route is added, and no local/session account-scope persistence exists.
