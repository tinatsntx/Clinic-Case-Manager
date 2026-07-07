# CaseProof Lab Directory Web Display Plan

Generated: 2026-06-19
Updated: 2026-06-20

Status: approved read-only web display implemented. The schema-only SQL migration, restore-drill count coverage, disabled flag scaffold, read-only Postgres store, approved disabled-by-default internal API routes, read-only web API client method, and Settings display now exist. The Dashboard may expose only the compact `Open CaseProof module` shortcut and does not summarize lab-directory probe results. This plan still does not add auth or config behavior changes, runtime writes, seeds, production flag enablement, public or no-login links, lab exchange, send-to-lab behavior, uploads or storage, AI/model calls, case packet tables, missing-info tables, routing-decision tables, or PHI behavior.

## Purpose

This plan defines the approved read-only web display for CaseProof lab-directory entries after the SQL migration, read-only Postgres store, and internal API routes were separately approved and implemented. The web display/client is implemented narrowly as a Settings display. The Dashboard may expose only the compact CaseProof module shortcut and does not summarize lab-directory probe results.

The implemented location is:

```text
Settings -> CaseProof lab directory
```

The implemented display is read-only and consumes only the minimized lab-directory DTO through the parameter-free web client.

The lab-directory dependency order is summarized in `docs/caseproof-lab-directory-implementation-dependency-matrix.md`. The web display comes after schema, restore-drill, disabled flag scaffolding, read-only Postgres store, internal API routes, and a read-only web API client.

The future synthetic acceptance smoke path is documented in `docs/caseproof-lab-directory-acceptance-smoke-plan.md`; its web display proof requires the Settings display to remain read-only, render allowed DTO fields only, exclude account IDs and raw rows, and avoid send/create/invite/verify buttons, lab exchange, and PHI.

## Allowed Display Fields

The implemented display renders only the minimized DTO fields from `CaseProofLabDirectoryApiDto`:

```ts
id
entryKind
displayName
connectionStatus
caseProofVerificationStatus
manualPacketAllowed
seamlessExchangeEligible
synthetic
```

`displayName` is for human recognition only and is not trusted identity. It must not merge labs, prove CaseProof verification, override account boundaries, or drive routing.

`seamlessExchangeEligible` is a candidate/diagnostic state, not permission to send.

`manualPacketAllowed` means a manual packet may be allowed by future policy; it does not mean automatic sending.

`synthetic` must be visible enough in non-production or demo contexts to avoid confusion, but it is not production permission.

## Forbidden Display Fields

The implemented web display must not render:

```text
createdByAccountId
owningAccountId
linkedCaseProofAccountId
accountId
raw DB rows
case packets
missing-info drafts
routing decisions
patient data
case data
attachments
OCR
AI output
notes
payloads
credentialed URLs
PHI
```

If diagnostics ever require account IDs or raw rows, that must be a separate admin-only plan and owner-approved slice.

## Implemented UX States

The implementation handles:

- disabled or endpoint 404;
- loading;
- empty list;
- entries available;
- error without raw payload.

Disabled copy should be:

```text
CaseProof lab directory is not enabled in this environment.
```

Empty state copy should be:

```text
No CaseProof lab directory entries are available for this account.
```

## Active Account Boundary

Web active-account runtime behavior for this display is backend-derived only. The web display relies on the approved backend route's server-derived account scope and does not invent client-side account selection, query-param account scope, or stored lab-directory account state.

The implemented web display does not:

- infer active account;
- pick the first account;
- pass account ID query params;
- pass user ID query params;
- store selected account;
- filter labs by Settings preview selection;
- expose labs across account boundaries.

The backend must determine account scope from authenticated server-side context, not from web arguments.

Runtime visibility stays behind the implemented disabled `CASEPROOF_LAB_DIRECTORY_ENABLED=false` flag scaffold described in `docs/caseproof-lab-directory-feature-flag-plan.md`.

## Implemented Client Contract

The implemented client method is:

```ts
listCaseProofLabDirectoryEntries(): Promise<{
  entries: Array<{
    id: string;
    entryKind: string;
    displayName: string;
    connectionStatus: string;
    caseProofVerificationStatus: string;
    manualPacketAllowed: boolean;
    seamlessExchangeEligible: boolean;
    synthetic: boolean;
  }>;
} | null>
```

Rules:

- no `accountId` argument;
- no `userId` argument;
- no query params;
- no request body;
- no POST, PUT, PATCH, or DELETE;
- backend determines account scope;
- 403 and 404 are handled as disabled or unavailable;
- raw error payloads are not rendered.

## Implementation Tests

The implementation slice tests:

- no display when route is disabled or returns 404;
- empty state renders safely;
- entries render with exact allowed fields;
- no account IDs or raw rows render;
- no case, packet, patient, attachment, OCR, AI, payload, notes, credentialed URL, or PHI data renders;
- no send, create, update, delete, invite, or verify buttons;
- no automatic exchange action;
- no query params, `userId`, or `accountId` in the client call;
- display name is never used as identity;
- seamless candidate text is clearly non-sending and non-approval;
- active-account absence fails closed;
- production preflight and PHI gates still require the lab-directory flag false in production until separately approved.

## Approval Phrase

Tina approved the web display/client implementation with this exact phrase:

```text
Approved: implement the read-only web CaseProof lab directory display.
```

Approval for the web display did not approve SQL migration changes, new store behavior, new backend API routes, writes, account switching, production flag enablement, lab exchange, public links, uploads/storage, AI/model calls, or PHI behavior.

## Existing Blockers Preserved

The SQL migration approval phrase has been used for the schema-only migration:

```text
Approved: create the schema-only CaseProof migration 019_caseproof_lab_directory.sql for tables caseproof_lab_directory_entries, with no runtime routes, writes, UI, production enablement, or PHI behavior.
```

The Postgres store approval phrase has already been used for the platform-local read-only store:

```text
Approved: implement the read-only CaseProof Postgres lab directory store.
```

The internal API route approval phrase has already been used for the disabled-by-default backend routes:

```text
Approved: implement the read-only internal CaseProof lab directory API routes.
```

The web-display phrase has now been provided and the existing backend route boundary remains disabled-by-default and read-only.

## Static Guard

`sync-backend/tests/caseproofLabDirectoryWebDisplayPlanDocs.test.ts` proves this remains approved web-only runtime. It verifies the plan and owner-review docs exist, the Settings UI location and allowed DTO fields are documented, forbidden fields are documented, display-name and seamless-candidate boundaries are explicit, client rules are parameter-free and read-only, approval phrases are recorded, the approved backend route boundary is recognized, and web runtime matches are limited to the approved client/App/Settings/type/style files.
