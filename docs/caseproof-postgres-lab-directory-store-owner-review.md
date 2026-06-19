# CaseProof Postgres Lab Directory Store Owner Review

Generated: 2026-06-19

Status: owner-review checkpoint only. No approval is recorded in this document. No Postgres lab directory store implementation exists yet.

## Proposed Future Scope

A future owner-approved slice may implement only a read-only Postgres lab directory store with these methods:

- `getLabDirectoryEntryById(createdByAccountId, entryId)`
- `listLabDirectoryEntriesForAccount(createdByAccountId)`
- `listSelectableLabDirectoryEntriesForAccount(createdByAccountId)`

The future implementation must reuse the existing pure mappers, use explicit column lists, require `created_by_account_id` as the directory boundary, filter soft-deleted rows, fail closed for invalid rows, preserve display-name non-identity, and return no PHI or payload fields.

The future implementation must not add:

- SQL migrations;
- database schema changes;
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

- [ ] Approve read-only Postgres lab directory store implementation?
- [ ] Confirm no routes or UI in the implementation slice?
- [ ] Confirm no write methods?
- [ ] Confirm `created_by_account_id` is the directory boundary?
- [ ] Confirm display name is not identity?
- [ ] Confirm no global entry ID lookup?
- [ ] Confirm pure mappers must be reused?
- [ ] Confirm no production flag enablement?
- [ ] Confirm no SQL migration or schema change in the store implementation slice?
- [ ] Confirm no PHI, OCR, notes, file bytes, image data, payloads, credentialed URLs, tokens, prompts, model responses, or free text can appear in outputs?
- [ ] Confirm Codex must stop before any later route, auth, write, UI, seed, flag, production, lab exchange, or PHI behavior?

## Required Future Approval Phrase

The implementation must not start until Tina provides this exact phrase:

```text
Approved: implement the read-only CaseProof Postgres lab directory store.
```

Approval by reference to this document, approval with missing method boundaries, or approval that omits read-only scope is insufficient.

## Stop Condition

After this planning slice, Codex must stop before adding any Postgres lab directory store implementation unless Tina provides the exact approval phrase above.

Approval for the future adapter would still not approve routes, UI, auth integration, config behavior changes, production enablement, SQL migrations, writes, lab exchange, uploads/storage, AI/model calls, or PHI behavior.
