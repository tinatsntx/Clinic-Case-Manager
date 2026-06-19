# CaseProof Web Account-Scope Display Owner Review

Generated: 2026-06-19

Status: approved implementation recorded. This document records the owner gate for the read-only web display of CaseProof account scopes. The approved slice adds only a Settings display and no-parameter web API client method; it does not add account switching, backend changes, routes, auth behavior, writes, account creation, local/session account selection, production flag enablement, or PHI behavior.

## Approved Slice

The slice adds a read-only web display showing the authenticated user's available account scopes from `GET /v1/caseproof/account-scopes`. This display is not account switching; it is a read-only view of backend-returned account scopes.

The display may show only:

```ts
accountId
accountKind
userId
membershipRole
```

It must not show display names, patient data, case data, lab data, case packets, missing-info drafts, routing decisions, attachments, OCR, AI output, raw DB rows, or PHI.

## Owner Decision

The original exact owner-gate phrase remains recorded:

```text
Approved: implement the read-only web CaseProof account-scope display.
```

Tina approved the implementation in Codex on 2026-06-19 with the Slice 26 instruction:

```text
Slice 26: implement the read-only web CaseProof account-scope display
```

## Required Checklist

- [x] Approve adding a read-only web account-scope display?
- [x] Confirm this is not account switching?
- [x] Confirm no active-account state or persistence?
- [x] Confirm no case/lab/packet/PHI data?
- [x] Confirm no writes or account creation?
- [x] Confirm no production flag enablement?
- [x] Confirm Tina's VA account separation remains the top invariant?

## Non-Approval Boundaries

This owner-review package does not approve:

- a web route, navigation item, page, or component beyond the Settings read-only account-scope panel;
- any web API client method beyond the no-parameter `listCaseProofAccountScopes` method;
- an account switcher;
- active-account selection, URL-state selection, local storage, or session storage;
- account-scoped case filtering or case authorization;
- backend route changes or additional CaseProof endpoints;
- auth integration changes;
- writes, account creation, update, delete, seed, or repair behavior;
- production flag enablement;
- public/no-login links;
- lab directory, lab exchange, or sending behavior;
- case packet, missing-info draft, attachment, OCR, AI, or raw-row rendering;
- production PHI behavior.

## Approval Record

Implementation approval is recorded for the narrow Slice 26 display only. The existing approved backend endpoint remains disabled by default, and this slice does not approve account switching, account-scoped case authorization, writes, production flag enablement, or production PHI use.
