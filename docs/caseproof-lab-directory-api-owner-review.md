# CaseProof Lab Directory API Owner Review

Generated: 2026-06-19

Status: owner approval recorded and backend route implemented. This approval was used only for internal, authenticated, read-only lab-directory API routes; it did not approve web UI, writes, production enablement, lab exchange, public links, uploads/storage, AI/model calls, or PHI behavior.

## Approved Scope

The owner-approved slice implemented only internal, authenticated, read-only lab-directory API routes:

```http
GET /v1/caseproof/lab-directory
GET /v1/caseproof/lab-directory/:entryId
```

The routes use the server-derived active account scope as the directory boundary, call only read-only lab-directory store methods, and return minimized lab-directory DTOs only.

The response fields may include only:

- `id`
- `entryKind`
- `displayName`
- `connectionStatus`
- `caseProofVerificationStatus`
- `manualPacketAllowed`
- `seamlessExchangeEligible`
- `synthetic`

The routes must not return `createdByAccountId`, `owningAccountId`, `linkedCaseProofAccountId`, raw DB rows, patient data, case data, case packets, missing-info drafts, routing decisions, attachments, OCR, AI output, or PHI.

## Non-Approval Boundaries

This owner-review package did not approve:

- SQL migrations;
- database schema changes;
- Postgres store implementation;
- web API client methods;
- UI;
- auth or config behavior changes;
- runtime writes;
- create, update, delete, invite, verify, or seed behavior;
- account switching;
- public or no-login links;
- lab exchange;
- uploads or storage;
- AI/model calls;
- case packet tables;
- missing-info tables;
- routing-decision tables;
- production flag enablement;
- PHI behavior.

## Owner Checklist

- [x] Approve read-only internal lab directory API routes?
- [x] Confirm no create/update/delete/invite/verify behavior?
- [x] Confirm routes require active account scope?
- [x] Confirm list uses active account ID as directory boundary?
- [x] Confirm detail lookup is by activeAccountId + entryId, not global entry ID?
- [x] Confirm response excludes account IDs and raw DB rows?
- [x] Confirm no lab exchange or case packets?
- [x] Confirm no production flag enablement?
- [x] Confirm no public/no-login links?
- [x] Confirm no PHI, OCR, notes, file bytes, image data, payloads, credentialed URLs, tokens, prompts, model responses, or free text can appear in outputs?

## Approval Phrase Used

The API implementation was unlocked only after Tina provided this exact phrase:

```text
Approved: implement the read-only internal CaseProof lab directory API routes.
```

Approval by reference to this document, approval with missing account-boundary terms, or approval that omits read-only scope remains insufficient for any future API expansion.

## Separate Blockers

The SQL migration and Postgres store were separate blockers. The API implementation proceeded only after the schema and read-only store prerequisites were separately approved, implemented, and verified.

SQL migration approval phrase:

```text
Approved: create the schema-only CaseProof migration 019_caseproof_lab_directory.sql for tables caseproof_lab_directory_entries, with no runtime routes, writes, UI, production enablement, or PHI behavior.
```

Postgres store approval phrase:

```text
Approved: implement the read-only CaseProof Postgres lab directory store.
```

Approval for these API routes still did not approve UI, writes, lab exchange, production flag enablement, public links, uploads/storage, AI/model calls, or PHI behavior.
