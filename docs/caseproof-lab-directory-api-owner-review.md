# CaseProof Lab Directory API Owner Review

Generated: 2026-06-19

Status: owner-review checkpoint only. No approval is recorded in this document. No lab-directory API route implementation exists yet.

## Proposed Future Scope

A future owner-approved slice may implement only internal, authenticated, read-only lab-directory API routes:

```http
GET /v1/caseproof/lab-directory
GET /v1/caseproof/lab-directory/:entryId
```

The future routes must use the active account scope as the directory boundary, call only read-only lab-directory store methods, and return minimized lab-directory DTOs only.

The future response fields may include only:

- `id`
- `entryKind`
- `displayName`
- `connectionStatus`
- `caseProofVerificationStatus`
- `manualPacketAllowed`
- `seamlessExchangeEligible`
- `synthetic`

The future routes must not return `createdByAccountId`, `owningAccountId`, `linkedCaseProofAccountId`, raw DB rows, patient data, case data, case packets, missing-info drafts, routing decisions, attachments, OCR, AI output, or PHI.

## Non-Approval Boundaries

This owner-review package does not approve:

- SQL migrations;
- database schema changes;
- Postgres store implementation;
- runtime routes or route registration;
- service wiring in `app.ts`;
- web API client methods;
- UI;
- auth or config behavior changes;
- runtime reads or writes;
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

- [ ] Approve read-only internal lab directory API routes?
- [ ] Confirm no create/update/delete/invite/verify behavior?
- [ ] Confirm routes require active account scope?
- [ ] Confirm list uses active account ID as directory boundary?
- [ ] Confirm detail lookup is by activeAccountId + entryId, not global entry ID?
- [ ] Confirm response excludes account IDs and raw DB rows?
- [ ] Confirm no lab exchange or case packets?
- [ ] Confirm no production flag enablement?
- [ ] Confirm no public/no-login links?
- [ ] Confirm no PHI, OCR, notes, file bytes, image data, payloads, credentialed URLs, tokens, prompts, model responses, or free text can appear in outputs?

## Required Future Approval Phrase

The API implementation must not start until Tina provides this exact phrase:

```text
Approved: implement the read-only internal CaseProof lab directory API routes.
```

Approval by reference to this document, approval with missing account-boundary terms, or approval that omits read-only scope is insufficient.

## Separate Blockers

The SQL migration and Postgres store remain separate blockers. The future API implementation may not proceed until the schema and read-only store prerequisites are separately approved, implemented, and verified.

SQL migration approval phrase:

```text
Approved: create the schema-only CaseProof migration 019_caseproof_lab_directory.sql for tables caseproof_lab_directory_entries, with no runtime routes, writes, UI, production enablement, or PHI behavior.
```

Postgres store approval phrase:

```text
Approved: implement the read-only CaseProof Postgres lab directory store.
```

Approval for the future API routes would still not approve UI, writes, lab exchange, production flag enablement, public links, uploads/storage, AI/model calls, or PHI behavior.
