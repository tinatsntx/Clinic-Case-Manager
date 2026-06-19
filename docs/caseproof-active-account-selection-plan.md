# CaseProof Active Account Selection Plan

Generated: 2026-06-19

Status: planning and static guards plus Slice 32 pure web helper only. This document plans future real account switching / active account selection, but does not implement active-account runtime state in App or routeable UI, account switcher behavior, account-scoped case filtering, account-scoped backend requests, account-scoped authorization, persistence, backend changes, routes, auth changes, writes, seeds, production flag enablement, public/no-login links, lab exchange, case packet access, lab directory access, uploads/storage, AI/model calls, migrations, or PHI behavior.

## Purpose

The Settings account-scope preview is intentionally safe because it has no app-wide effect. Real active-account selection is different: it will eventually affect which records a user can see and which account boundary a workflow belongs to. That makes real active-account selection authorization-sensitive and requires a clear gate ladder before implementation.

This plan documents the future contract and the static guards that must stay in place until a separate owner-approved implementation slice begins.

## Preview Selection Versus Real Switching

```text
Preview selection:
- Settings-only
- in-memory only
- no app-wide effect
- no authorization effect
- no case filtering

Real active-account selection:
- future app-wide account boundary
- will eventually affect case visibility and write scope
- must be treated as authorization-sensitive
```

The current preview selector remains read-only and local to Settings. It is not a switcher, not authorization, not routing, not case filtering, and not backend request scoping.

## Future Minimal Active-Account Shape

Future implementation should start from this minimal active-account shape:

```ts
export interface ActiveCaseProofAccountScope {
  accountId: string;
  accountKind: "va_clinic" | "doctor_office" | "dental_lab" | "demo" | "platform_admin";
  userId: string;
  membershipRole: "owner" | "admin" | "operator" | "viewer";
}
```

No display name. No patient data. No case data. No lab data. No case packet data. No lab directory data. No missing-info drafts. No routing decisions. No attachment data. No OCR data. No AI output. No raw database rows. No PHI or payload fields.

## Future Selection Rules

The future implementation must:

- select by `accountId` only;
- use the existing account-scope selection contract;
- never select by display name;
- never auto-select the first account;
- fail closed on duplicate account IDs;
- fail closed on invalid scopes;
- preserve Tina's VA account as `va_clinic`;
- keep doctor-office, dental-lab, demo, and platform-admin accounts separate;
- not authorize case access by itself;
- not expose PHI or case/lab/packet data.

## Future Storage Decision

No active-account persistence is approved yet.

Future options to evaluate later:

```text
Option A: in-memory only
Option B: session-only, cleared on browser close
Option C: server-side preference
```

For the first implementation, the plan recommends starting with in-memory only.

Explicit first-implementation rule:

```text
Do not use localStorage or URL query params for active account selection in the first implementation.
```

Session storage is also not approved by this planning slice. If a future slice proposes session storage, it must separately prove logout/session-expiration clearing, disabled-endpoint behavior, and no PHI-bearing or account-scoped authorization drift.

## Runtime Gate Ladder

Future implementation must proceed in this order:

1. Pure web active-account state helper.
2. Web tests for in-memory selection only.
3. Settings-only selector UI.
4. No case filtering yet.
5. Explicit active-account banner.
6. Backend account-scoped read contract.
7. Account-scoped case query plan.
8. Account-scoped authorization tests.
9. Limited synthetic pilot.
10. Production/PHI gate review.

The first three steps must remain non-authorizing. Backend account-scoped reads, case filtering, case visibility, write scope, and production PHI behavior require later owner-approved slices.

## Slice 32 Non-Authorizing Web State Helper

Slice 32 implements only the first runtime gate-ladder step as a pure TypeScript helper in `web/src/domain/caseProofActiveAccountState.ts`.

The helper:

- is in-memory only;
- reuses the existing account-scope selection helper;
- selects by `accountId` only;
- never auto-selects the first account;
- fails closed on missing, unknown, duplicate, or invalid scopes;
- preserves Tina's VA account as `va_clinic`;
- returns frozen exact-field selected-scope copies with only `accountId`, `accountKind`, `userId`, and `membershipRole`;
- supports explicit safe clear states for initial, manual-clear, scope-list-changed, logout, session-expired, and disabled-endpoint cases;
- does not include display name, patient, case, lab, packet, routing, attachment, OCR, AI, raw-row, PHI, payload, or database-row fields.

The helper remains unwired. It is not imported by `App`, Settings, routes, the API client, backend route files, or any runtime account-scoped case behavior. It does not read or write localStorage, sessionStorage, URL/query state, route state, browser history, backend storage, cookies, auth/session state, or production flags.

This helper is not account switching, not authorization, not case filtering, not backend request scoping, not UI, and not approval for real active-account runtime behavior outside the pure domain helper.

## Required Future Tests

Future implementation tests must include:

- no default first-account selection;
- valid account ID selection works;
- invalid account ID fails closed;
- duplicate account ID fails closed;
- VA account remains `va_clinic`;
- display name is not used;
- no localStorage/sessionStorage/URL persistence;
- no case filtering from selected account until a separate case-scope slice;
- no backend request adds account ID until explicitly planned;
- selected account object has exact four fields;
- no PHI/payload fields;
- switching clears safely on logout/session expiration;
- disabled backend endpoint leaves no active account selected.

## Explicit Non-Goals

These slices do not add:

- active-account runtime state in App or routeable UI;
- account switcher behavior;
- account-scoped case filtering;
- account-scoped backend requests;
- account-scoped authorization;
- persisted selected account;
- localStorage/sessionStorage selected account;
- URL/query selected account;
- route-state selected account;
- backend changes;
- new routes;
- auth changes;
- writes;
- seeds;
- production flag enablement;
- public/no-login links;
- lab exchange;
- case packet access;
- lab directory access;
- uploads/storage;
- AI/model calls;
- migrations;
- PHI behavior.

## Owner-Review Language

Actual account-switching implementation is authorization-sensitive and should be started only after this plan is complete and the next slice is explicitly scoped as non-authorizing.

```text
Slice 32 is helper-only and does not approve UI. Any future UI slice requires separate explicit owner approval and must remain non-authorizing and in-memory only. Any slice that makes active account affect authorization, case visibility, case filtering, backend requests, routes, writes, storage, production flags, or PHI behavior requires a separate explicit owner approval.
```

## Static Guard

`sync-backend/tests/caseproofActiveAccountSelectionPlanDocs.test.ts` proves the docs keep the Slice 32 helper separate from real active-account switching. It verifies the plan and safety review docs exist, preview and real switching are distinct, active account is authorization-sensitive, display-name identity is prohibited, local/session storage and URL persistence are not approved for the first implementation, case filtering and account-scoped backend requests are not approved yet, VA separation is preserved, the exact four future active-account fields are documented, and likely runtime files do not contain active-account implementation tokens.

`sync-backend/tests/caseproofWebActiveAccountStateBoundary.test.ts` proves the Slice 32 helper stays pure, non-authorizing, in-memory, field-minimized, storage-free, route-free, backend-free, and unwired from runtime UI, API calls, case filtering, authorization, writes, production flags, and PHI behavior.
