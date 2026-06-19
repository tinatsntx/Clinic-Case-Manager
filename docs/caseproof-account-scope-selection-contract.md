# CaseProof Account-Scope Selection Contract

Generated: 2026-06-19

Status: pure/unwired contract complete. Slice 28 defines a deterministic account-scope selection contract for future active-account selection. Slice 29 uses the same accountId-only idea for a Settings-local read-only preview, and Slice 30 hardens proof that the preview stays Settings-only and side-effect-free. These slices still do not implement account switching, active-account runtime state, persistence, routes, auth changes, writes, production flag enablement, or PHI behavior.

## Purpose

This contract prepares future account switching by defining how a requested account ID can be matched against the authenticated user's already-available CaseProof account scopes.

The contract input is:

```ts
availableScopes: AccountScope[]
requestedAccountId: string | null
```

The output is a controlled selection result:

```ts
status:
  | "selected"
  | "no_selection_requested"
  | "requested_scope_not_found"
  | "ambiguous_scope"
  | "invalid_scope_list"
  | "blocked"
selectedScope: AccountScope | null
reasonCodes: AccountScopeSelectionReasonCode[]
```

`selectedScope`, when present, contains exactly:

```text
accountId
accountKind
userId
membershipRole
```

## Not Account Switching Yet

This is not a UI switcher and not an active runtime account feature. It is a pure contract that can be tested before any future runtime or web integration is approved.

The contract intentionally does not:

- persist selected account choice;
- create active-account state;
- create persisted or app-wide account switching UI;
- create a web route, backend route, or route parameter;
- read or write local storage, session storage, URL search params, or route state;
- filter cases by account;
- authorize case, lab directory, packet, missing-info, routing, upload, storage, AI, or OCR access;
- change backend auth behavior;
- enable production flags;
- create seed data or migrations;
- expose PHI or raw payload fields.

## Selection Rules

- Selection is by `accountId` only.
- Display names are not identity and never participate in matching.
- If no account is requested, the result is `no_selection_requested`; the first available scope is never auto-selected.
- If a requested account ID is not present, the result is fail-closed.
- If any account ID appears more than once in the available scope list, the result is fail-closed as ambiguous.
- If the scope list contains invalid or polluted scope objects, the result is fail-closed.
- VA, doctor-office, dental-lab, demo, and platform-admin account scopes remain separate.
- Demo/synthetic-style separation is represented by the `demo` account kind and must not be inferred from display text.
- A selected scope is a defensive frozen copy and must not be mutated into another account kind.
- A selected scope does not authorize case access, lab access, packet access, routing, sending, uploads, storage, AI calls, or PHI behavior.

## Helpers

`sync-backend/src/platform/accountScopeSelection.ts` exports pure helpers only:

- `selectAccountScope(availableScopes, requestedAccountId)`
- `listSelectableAccountScopes(availableScopes)`
- `assertSelectedScopeMatchesAvailableScope(selectedScope, availableScopes)`
- `isAccountSelectionSafeForDisplay(result)`

The module may be exported from the pure platform barrel for planning/test discoverability, consistent with other pure platform contracts. It must not be imported by runtime routes, app startup, web client code, or UI code until a later owner-approved implementation slice defines the runtime gate.

## Runtime And Web Gates Before Integration

Before any future runtime/web integration, require a separate owner-approved slice that defines:

- where selected account state lives;
- how it avoids local/session storage and unsafe URL state;
- how backend-authenticated scopes are refreshed and validated;
- how case/lab/packet authorization is separately checked after selection;
- how VA account separation remains the top invariant;
- how production preflight and PHI gates remain default-closed;
- how no display name, patient, case, lab, packet, OCR, AI, raw-row, or PHI fields enter the selection result.

## Tests

`sync-backend/tests/platformAccountScopeSelection.test.ts` proves the pure contract behavior and static runtime boundary:

- valid requested account IDs select the matching scope;
- missing requested account IDs do not default to the first scope;
- unknown account IDs fail closed;
- duplicate account IDs fail closed;
- invalid or polluted scope lists fail closed;
- VA, doctor-office, dental-lab, demo, and platform-admin scopes remain separate;
- selected scopes contain exactly `accountId`, `accountKind`, `userId`, and `membershipRole`;
- display names do not participate in identity;
- no case, lab, packet, routing, OCR, AI, raw-row, or PHI fields appear in outputs;
- returned objects are copy-safe and frozen;
- selection is deterministic regardless of input order except duplicate detection;
- empty scope lists behave safely;
- the new module is not imported by runtime routes, app startup, web client files, or UI files.

`sync-backend/tests/caseproofWebAccountScopeDisplayBoundary.test.ts` and `web/src/test/App.test.tsx` additionally prove the Settings preview stays local to the web display: preview clicks do not trigger backend APIs, storage writes/removals, URL or history-state updates, route changes, case filtering, authorization changes, case/lab/packet visibility, AI calls, or PHI-bearing output.
