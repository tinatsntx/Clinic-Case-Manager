# CaseProof Postgres Lab Directory Store Owner Review

Generated: 2026-06-19
Updated: 2026-06-20

Decision recorded: Tina approved the read-only Postgres lab directory store implementation for CaseProof lab-directory entries on 2026-06-20.

Status: approved implementation recorded. The Postgres lab directory store exists as a read-only, platform-local adapter only. No routes, route registration, service wiring, UI, auth or config behavior changes, writes, production flag enablement, lab exchange, or PHI behavior are approved by this document.

## Approved Scope

The owner-approved slice may implement only a read-only Postgres lab directory store with these methods:

- `getLabDirectoryEntryById(createdByAccountId, entryId)`
- `listLabDirectoryEntriesForAccount(createdByAccountId)`
- `listSelectableLabDirectoryEntriesForAccount(createdByAccountId)`

The implementation must reuse the existing pure mappers, use explicit column lists, require `created_by_account_id` as the directory boundary, filter soft-deleted rows, fail closed for invalid rows, preserve display-name non-identity, and return no PHI or payload fields.

The implementation must not add:

- create, update, delete, upsert, repair, archive, or seed methods;
- runtime routes or route registration;
- service wiring in `app.ts`;
- UI;
- auth or OIDC behavior;
- config behavior changes;
- production flag enablement;
- public or no-login links;
- lab exchange;
- uploads or storage;
- AI/model calls;
- case packet tables;
- missing-info tables;
- routing-decision tables;
- PHI behavior.

## Decision Checklist

- [x] Approve read-only Postgres lab directory store implementation?
- [x] Confirm no routes or UI in the implementation slice?
- [x] Confirm no write methods?
- [x] Confirm `created_by_account_id` is the directory boundary?
- [x] Confirm display name is not identity?
- [x] Confirm no global entry ID lookup?
- [x] Confirm pure mappers must be reused?
- [x] Confirm no production flag enablement?
- [x] Confirm no schema change in the store implementation slice?
- [x] Confirm no PHI, OCR, notes, file bytes, image data, payloads, credentialed URLs, tokens, prompts, model responses, or free text can appear in outputs?
- [x] Confirm Codex must stop before any later route, auth, write, UI, seed, flag, production, lab exchange, or PHI behavior?

## Approval Phrase Used

Implementation started only after Tina provided this exact phrase:

```text
Approved: implement the read-only CaseProof Postgres lab directory store.
```

Approval by reference to this document, approval with missing method boundaries, or approval that omits read-only scope remains insufficient for any later layer.

## Stop Condition

After this implementation slice, Codex must stop before adding internal API routes unless Tina provides the exact API route approval phrase recorded in `docs/caseproof-lab-directory-implementation-handoff.md`.

Approval for this adapter still does not approve routes, UI, auth integration, config behavior changes, production enablement, schema changes, writes, lab exchange, uploads/storage, AI/model calls, or PHI behavior.
