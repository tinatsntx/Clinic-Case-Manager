# CaseProof Web Account-Scope Display Plan

Generated: 2026-06-19

Status: owner-review planning only. This document plans a future read-only web display for available CaseProof account scopes returned by the existing disabled backend endpoint, `GET /v1/caseproof/account-scopes`. It does not implement a web UI, web API client method, account switcher, active-account state, backend route, auth behavior, write path, seed data, production flag enablement, or PHI behavior.

## Future Surface Purpose

The future web surface would be a read-only display of the current authenticated user's available CaseProof account scopes. It exists only to let the user inspect which scopes the backend says are available after a separately approved web integration slice.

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

This future display is not account switching; it is a read-only view of backend-returned account scopes.

It must not:

- set an active account;
- expose an account switcher;
- persist account choice;
- filter cases by account;
- authorize case access;
- change backend behavior;
- create account-scoped routes.

No local storage, session storage, URL parameter, query parameter, hidden field, route state, or browser cache may persist an account-scope selection in this planned display.

## Future UX Concept

A conservative future location could be:

```text
Settings -> CaseProof accounts
```

or:

```text
Settings -> Account scopes
```

The surface should be visible only after the backend account-scope endpoint work is approved for web consumption and a future web integration slice is separately approved. Until then, the web app must continue to have no CaseProof account-scope route, no component, no navigation entry, and no API client method.

## Future Web API Client Contract

A later approved web integration may add a client method shaped like:

```ts
listCaseProofAccountScopes(): Promise<{
  scopes: Array<{
    accountId: string;
    accountKind: string;
    userId: string;
    membershipRole: string;
  }>;
}>;
```

The client must not accept `userId`, `accountId`, account-kind, role, or display-name parameters. It must rely on the backend-authenticated actor only. The web client method is not implemented in this slice.

## Required Future Tests

The implementation slice must add tests proving:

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

This plan does not approve or implement:

- web UI;
- web API client method;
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

Implementation of the future web display requires Tina's exact approval before any web UI or API client method is added:

```text
Approved: implement the read-only web CaseProof account-scope display.
```

Required checklist:

- [ ] Approve adding a read-only web account-scope display?
- [ ] Confirm this is not account switching?
- [ ] Confirm no active-account state or persistence?
- [ ] Confirm no case/lab/packet/PHI data?
- [ ] Confirm no writes or account creation?
- [ ] Confirm no production flag enablement?
- [ ] Confirm Tina's VA account separation remains the top invariant?

## Static Guard

`sync-backend/tests/caseproofWebAccountScopeDisplayPlanDocs.test.ts` proves this remains planning only. It verifies the docs exist, the future display is read-only and not account switching, the only planned fields are `accountId`, `accountKind`, `userId`, and `membershipRole`, denylisted display/payload/PHI data is excluded, the exact owner approval phrase is present, and no web API client, route, component, or local/session account-scope persistence exists yet.
