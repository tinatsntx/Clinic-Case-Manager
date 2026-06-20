# CaseProof Lab Directory API DTO Contract

Generated: 2026-06-19

Status: pure DTO contract, mapper, tests, and documentation only. This slice does not add SQL migrations, database schema changes, Postgres store implementation, runtime routes, route registration, service wiring, web API client methods, UI, auth or config behavior changes, runtime reads or writes, seeds, production flag enablement, public or no-login links, lab exchange, uploads or storage, AI/model calls, case packet tables, missing-info tables, routing-decision tables, or PHI behavior.

## Purpose

`CaseProofLabDirectoryApiDto` defines the minimized response shape that future internal lab-directory API routes may use after the SQL migration, read-only store, and route implementation are separately approved and implemented.

The contract exists so the route response can be reviewed before it is wired. It maps from the existing pure `LabDirectoryEntry` semantics and does not create a database, route, web display, or exchange path.

Slice 48 adopts the shared synthetic lab-directory fixture builders in `sync-backend/tests/platformLabDirectoryApiDto.test.ts`. The tests derive DTO-ready `LabDirectoryEntry` inputs by mapping synthetic persistence rows through the existing pure row mapper, so the DTO coverage stays aligned with the fixture source without importing fixtures into runtime code.

Slice 50 adds `docs/caseproof-lab-directory-import-boundary.md` and `sync-backend/tests/caseproofLabDirectoryImportBoundary.test.ts`. The DTO fixture coverage remains pure and import-boundary-hardened: no DTO shape changes, no route, no web client, no UI, and no runtime DTO import are approved by this guard.

## Allowed Shape

The DTO contains exactly eight fields:

```ts
CaseProofLabDirectoryApiDto {
  id: string;
  entryKind: "caseproof_lab" | "unmanaged_lab" | "in_house_lab";
  displayName: string;
  connectionStatus: "active" | "inactive" | "pending_invite" | "blocked" | "not_connected";
  caseProofVerificationStatus: "verified" | "pending" | "revoked" | "not_applicable";
  manualPacketAllowed: boolean;
  seamlessExchangeEligible: boolean;
  synthetic: boolean;
}
```

The list wrapper is `CaseProofLabDirectoryListResponse { entries }`.

The detail wrapper is `CaseProofLabDirectoryEntryResponse { entry }`.

## Forbidden Fields

The DTO must not expose:

- `createdByAccountId`
- `owningAccountId`
- `linkedCaseProofAccountId`
- `accountId`
- raw DB rows
- patient data
- case data
- case packets
- missing-info drafts
- routing decisions
- attachments
- OCR output
- AI output
- payloads, bytes, notes, logs, or PHI

Account IDs are excluded from the normal internal API response because the future route must derive account scope from authenticated backend context and active account membership, not from response payloads or frontend identity matching. If internal diagnostics later need account IDs, that requires a separate admin-only plan and owner-approved slice.

## Display Name Boundary

`displayName` is present only for human recognition. It is not identity, does not prove CaseProof verification, does not merge duplicate lab names, and must not override directory row identity, active account scope, or routing policy.

## Manual And Seamless Semantics

The mapper reuses existing pure lab-directory helpers:

- unmanaged labs can be manual-only candidates and are not seamless exchange candidates;
- active verified linked CaseProof labs can become seamless exchange candidates only when the existing pure contract says so;
- in-house labs remain internal and must not become external exchange;
- blocked, inactive, pending, revoked, and not-connected entries fail closed for seamless exchange unless the existing pure contract explicitly allows them;
- synthetic state is preserved but is not production permission.

DTO success does not approve lab exchange, sending, public links, case-packet creation, missing-info drafts, uploads, AI/model calls, or PHI behavior.

## Helper Surface

The pure helper surface is:

- `mapLabDirectoryEntryToApiDto(entry)`
- `buildLabDirectoryListResponse(entries)`
- `buildLabDirectoryEntryResponse(entry)`
- `isSafeLabDirectoryApiDto(value)`

Invalid entries fail closed and do not produce DTOs. List responses preserve caller order; future store or route code owns database ordering. Outputs are frozen defensive copies.

## Not Implemented

This slice does not implement:

- `GET /v1/caseproof/lab-directory`
- `GET /v1/caseproof/lab-directory/:entryId`
- web API client methods
- web display
- account switching
- Postgres store methods
- SQL migration `019_caseproof_lab_directory.sql`
- config parsing or `CASEPROOF_LAB_DIRECTORY_ENABLED`
- production preflight or PHI-gate changes

## Future Gates

Future route implementation still requires the exact route approval phrase documented in `docs/caseproof-lab-directory-api-plan.md`, and still depends on the separately approved SQL migration and read-only Postgres lab-directory store.

Future web display implementation is planned in `docs/caseproof-lab-directory-web-display-plan.md`, but implementation remains separately blocked. It may consume only the minimized DTO shape, must not display account IDs or raw rows, and must remain read-only and non-exchange until separately owner-approved.
