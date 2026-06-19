# CaseProof Web Account-Scope Display Plan

Generated: 2026-06-19

Status: approved implementation complete. Slice 27 boundary hardening, Slice 29 read-only selection preview, and Slice 30 preview-boundary hardening are also complete. This document records the narrow read-only web display for available CaseProof account scopes returned by the existing disabled backend endpoint, `GET /v1/caseproof/account-scopes`. It implements only a Settings display plus a no-parameter web API client method and a Settings-local preview selection. It does not implement an account switcher, active-account state, backend route, auth behavior, write path, seed data, production flag enablement, or PHI behavior.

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

No new route, page, navigation item, hidden field, persisted account selector, or app-wide account-choice control is added. When the endpoint returns 404 or 403, no CaseProof account-scope display is rendered. When the endpoint returns an empty array, Settings shows an empty state without creating account state. Slice 29 adds only a Settings-local read-only preview choice from visible account scopes.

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
- no display data when the endpoint returns 403;
- no crash when the scopes array is empty;
- response fields are minimized to `accountId`, `accountKind`, `userId`, and `membershipRole`;
- rendered table columns remain exactly Preview, Account ID, Kind, User ID, and Role;
- no display names are rendered;
- no account switching side effect occurs;
- no local storage or session storage account selection is written;
- no case, lab, packet, attachment, OCR, AI, raw-row, or PHI data is rendered;
- a user with VA, doctor-office, and dental-lab scopes sees separate entries;
- the display region contains no account-selection buttons, links, selects, textboxes, or hidden controls;
- the web client sends no `userId` or `accountId` query parameters, request body, or method override;
- non-403/404 endpoint errors are preserved instead of being hidden as disabled state;
- production preflight and PHI gates still require `CASEPROOF_ACCOUNTS_ENABLED=false`.

## Slice 29 Selection Preview

Slice 29 adds a Settings-only read-only selection preview. This lets a user choose one visible account scope and see a preview of that scope boundary.

The UI copy states:

```text
Preview only - this does not switch accounts or change case access.
```

The preview:

- exists only inside the Settings account-scope display;
- uses in-memory React state only;
- resets naturally on navigation or refresh;
- never writes to local storage, session storage, URL params, route state, backend storage, or browser cache;
- never changes API calls, case filtering, auth/session state, routing, authorization, or app behavior;
- never selects a default account automatically;
- fails closed for unknown, duplicate, invalid, or polluted scope inputs;
- shows selected preview fields only as `accountId`, `accountKind`, `userId`, and `membershipRole`;
- does not render display names, patient data, case data, lab directory data, case packets, missing-info drafts, routing decisions, attachments, OCR, AI output, raw DB rows, or PHI.

## Slice 30 Preview Boundary Hardening

Slice 30 adds test and documentation hardening only. It does not change the runtime display, backend endpoint, account-scope client, auth behavior, or persistence behavior.

The hardening proves:

- selecting a preview radio does not call account-scope, case, patient, task, doctor-contact, pending-review, operational-asset, audit, export, or AI APIs;
- selecting a preview radio does not write or remove local/session storage account choices;
- selecting a preview radio does not change URL, browser history state, routes, auth/session, case filtering, or app-wide behavior;
- polluted or duplicate scope inputs remain visually fail-closed with no selected preview and no checked radio;
- the selected preview remains gated by a successful selection result and shows only `accountId`, `accountKind`, `userId`, and `membershipRole`;
- static guards continue to block active-account naming, account switching controls, storage-backed account choice, URL or route-state account selection, backend route changes, case/lab/packet visibility coupling, and PHI/payload fields.

## Slice 27 Boundary Hardening

Slice 27 adds test and documentation hardening only. It does not change the runtime display or backend endpoint.

The hardening proves:

- Settings renders the CaseProof account-scope section only from the backend account-scope response;
- disabled, forbidden, or unavailable endpoint states do not crash and do not show misleading account data;
- empty scope arrays render only the safe empty state;
- multiple scopes render as separate rows without merging VA, doctor-office, or dental-lab scopes;
- the UI and `CaseProofAccountScope` type remain limited to `accountId`, `accountKind`, `userId`, and `membershipRole`;
- the UI does not render display names, synthetic/environment/status/deleted metadata, patient data, case data, lab directory data, case packets, missing-info drafts, routing decisions, attachments, OCR, AI output, raw database rows, or PHI;
- no button, select, link, callback, state variable, route, local storage, session storage, URL parameter, or route state performs account switching or persists selected account choice;
- the web client method still accepts no arguments and sends no `userId`, `accountId`, query string, body, or mutating method;
- backend production preflight and the PHI gate still require `CASEPROOF_ACCOUNTS_ENABLED=false`.

## Account Separation Requirements

- Tina's VA account scope must remain separate from doctor-office, dental-lab, demo, and commercial account scopes.
- A user may have multiple memberships, but the display must not merge or normalize account IDs together.
- Demo/synthetic and production-style memberships must remain visibly distinct only through backend-approved scope fields.
- Account display labels, lab labels, patient identifiers, case identifiers, and packet labels must never become permission input.

## Explicit Non-Goals

This implementation does not approve or implement:

- additional web UI beyond the Settings read-only scope display and Settings-local read-only preview;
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

`sync-backend/tests/caseproofWebAccountScopeDisplayBoundary.test.ts` adds Slice 27 and Slice 30 hardening. It statically checks the runtime type, Settings section, selected-preview status gate, web preview helper, web client method, App loading boundary, route table, account-selection storage/query denylist, and production/PHI gate requirements without importing runtime code.
