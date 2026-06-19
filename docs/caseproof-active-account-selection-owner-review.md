# CaseProof Active Account Selection Owner Review

Generated: 2026-06-19

Status: planning safety record plus Slice 32 pure helper record only. Slice 32 adds an unwired, in-memory, non-authorizing web helper. No owner approval is recorded here for App-level or routeable active-account runtime state, account switcher behavior, account-scoped case filtering, account-scoped backend requests, account-scoped authorization, persistence, backend changes, routes, auth changes, writes, production flag enablement, or PHI behavior.

## Planning Scope

Slice 31 documented the future real account switching / active account selection boundary. Slice 32 adds only a pure, unwired, in-memory web state helper and tests for the first gate-ladder step. It is not a runtime switcher.

The current Settings preview remains:

- Settings-only;
- in-memory only;
- read-only;
- non-authorizing;
- not case filtering;
- not backend request scoping.

Real active-account selection is authorization-sensitive because it will eventually affect case visibility, workflow account boundaries, and write scope. It must not be implemented from this planning slice.

The Slice 32 helper does not approve or implement:

- App-level active-account state;
- routeable selected-account state;
- Settings switcher UI;
- account-scoped case filtering;
- backend account-scoped requests;
- authorization decisions;
- persistence, storage, URL/query state, or browser history state;
- backend changes, writes, production flags, or PHI behavior.

## Safety Language

Actual account-switching implementation is authorization-sensitive and should be started only after this plan is complete and the next slice is explicitly scoped as non-authorizing.

Use this language for the next implementation gate:

```text
Slice 32 is helper-only and does not approve UI. Any future UI slice requires separate explicit owner approval and must remain non-authorizing and in-memory only. Any slice that makes active account affect authorization, case visibility, case filtering, backend requests, routes, writes, storage, production flags, or PHI behavior requires a separate explicit owner approval.
```

## Owner Checklist For A Future Implementation Gate

- [ ] Confirm any future UI implementation has separate exact approval and remains non-authorizing and in-memory only?
- [ ] Confirm no account-scoped case filtering?
- [ ] Confirm no backend account-scoped requests?
- [ ] Confirm no account-scoped authorization?
- [ ] Confirm no localStorage, sessionStorage, URL, query, route-state, or browser-cache persistence?
- [ ] Confirm no backend changes or new routes?
- [ ] Confirm no auth changes?
- [ ] Confirm no writes, seeds, or migrations?
- [ ] Confirm no production flag enablement?
- [ ] Confirm no public/no-login links, lab exchange, case packet access, lab directory access, uploads/storage, AI/model calls, or PHI behavior?
- [ ] Confirm Tina's VA account remains `va_clinic` and separate from doctor-office, dental-lab, demo, and platform-admin accounts?
- [ ] Confirm display names are never identity or permission input?
- [ ] Confirm the active account object has exactly `accountId`, `accountKind`, `userId`, and `membershipRole`?

## Non-Approval Statement

This owner-review record does not approve implementation. It is a guardrail for a later owner-approved slice.
