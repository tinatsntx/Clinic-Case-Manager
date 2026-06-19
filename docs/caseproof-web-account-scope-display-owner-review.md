# CaseProof Web Account-Scope Display Owner Review

Generated: 2026-06-19

Status: not approved for implementation. This document records the owner gate for a future read-only web display of CaseProof account scopes. It is planning only and does not add web UI, web API client methods, account switching, backend changes, routes, auth behavior, writes, account creation, local/session account selection, production flag enablement, or PHI behavior.

## Proposed Future Slice

The future slice may add a read-only web display showing the authenticated user's available account scopes from `GET /v1/caseproof/account-scopes`. This future display is not account switching; it is a read-only view of backend-returned account scopes.

The future display may show only:

```ts
accountId
accountKind
userId
membershipRole
```

It must not show display names, patient data, case data, lab data, case packets, missing-info drafts, routing decisions, attachments, OCR, AI output, raw DB rows, or PHI.

## Required Owner Decision

Implementation must not start until Tina provides this exact phrase:

```text
Approved: implement the read-only web CaseProof account-scope display.
```

## Required Checklist

- [ ] Approve adding a read-only web account-scope display?
- [ ] Confirm this is not account switching?
- [ ] Confirm no active-account state or persistence?
- [ ] Confirm no case/lab/packet/PHI data?
- [ ] Confirm no writes or account creation?
- [ ] Confirm no production flag enablement?
- [ ] Confirm Tina's VA account separation remains the top invariant?

## Non-Approval Boundaries

This owner-review package does not approve:

- a web route, navigation item, page, component, or settings panel;
- a web API client method for account scopes;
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

No implementation approval is recorded yet for the future web display. The existing approved backend endpoint remains disabled by default and backend-only until a separate web implementation phrase is provided.
