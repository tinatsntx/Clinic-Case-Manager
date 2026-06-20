# CaseProof Postgres Lab Directory Store Boundary

Generated: 2026-06-20

Status: tests and documentation hardening for the approved read-only Postgres lab-directory store. This slice does not add backend routes, route registration, service wiring, web API client methods, UI, auth behavior changes, runtime writes, seed data, production flag enablement, public or no-login links, lab exchange, uploads or storage, AI/model calls, case packet behavior, missing-info behavior, routing-decision behavior, or PHI behavior.

## Boundary Summary

The store exists in `sync-backend/src/platform/caseProofPostgresLabDirectoryStore.ts`.

It is read-only. It exposes only:

- `getLabDirectoryEntryById(createdByAccountId, entryId)`;
- `listLabDirectoryEntriesForAccount(createdByAccountId)`;
- `listSelectableLabDirectoryEntriesForAccount(createdByAccountId)`.

The store is not route-wired. It is not imported by backend app, route, service, database connection/type, or web runtime files. It is not web-facing and has no Settings display, web client method, or public URL.

The store reads only `caseproof_lab_directory_entries` and uses explicit metadata columns:

- `id`;
- `created_by_account_id`;
- `entry_kind`;
- `display_name`;
- `connection_status`;
- `caseproof_verification_status`;
- `owning_account_id`;
- `linked_caseproof_account_id`;
- `synthetic`;
- `created_at`;
- `updated_at`;
- `deleted_at`.

The `created_by_account_id` column is the account boundary. Detail lookup must require both `created_by_account_id` and `id`; global ID lookup is not allowed. List lookup must require `created_by_account_id` and exclude `deleted_at` rows.

The display name is not identity. Duplicate display names across accounts must not merge records, create authorization, or create lab exchange permissions.

No writes exist. The store must not add create, insert, update, delete, upsert, archive, soft-delete, seed, repair, or migration behavior.

No lab exchange exists. The selectable/seamless flags remain pure metadata contract output and do not send, upload, share, route, or exchange case packets.

No production enablement exists. `CASEPROOF_LAB_DIRECTORY_ENABLED` remains required-false in config defaults, production preflight, and PHI production gate checks, and it does not register any lab-directory route.

No PHI behavior exists. The store returns minimized lab-directory metadata mapped through existing pure mappers and does not expose patient, case, OCR, payload, token, attachment, message, or audit body fields.

## Static Guard

`sync-backend/tests/caseproofPostgresLabDirectoryStoreBoundary.test.ts` proves:

- the store file exists but is unwired from app, routes, services, database connection/type files, and web runtime files;
- no lab-directory route strings appear in backend, web, script, native iOS `Sources`, or `Supporting` runtime surfaces;
- the store source contains no write-style method or SQL tokens;
- the store source contains no `SELECT *`;
- the store source targets only `caseproof_lab_directory_entries`;
- the store source does not touch case packet, requirement, missing-info, or routing-decision tables;
- the store source uses explicit columns and account-bound predicates;
- the disabled lab-directory flag remains route-free;
- negative assertions report only offending file paths and matched tokens.

`sync-backend/tests/platformPostgresLabDirectoryStore.test.ts` separately proves runtime behavior against a queued query client, including account-bound detail lookup, deleted-row exclusion, invalid-row fail-closed behavior, foreign-row exclusion, duplicate-ID fail-closed behavior, display-name non-identity across accounts, selectable/manual/seamless pure semantics, frozen defensive copies, and PHI/payload field denial.

## Next Layer

The next runtime layer is internal read-only API routes. It must remain separate and route-gated until Tina gives the exact approval phrase:

```text
Approved: implement the read-only internal CaseProof lab directory API routes.
```

That future layer must still use `CASEPROOF_LAB_DIRECTORY_ENABLED`, require authenticated actor and active account scope, call only this read-only store, return a minimized DTO, and add no web client, UI, writes, production enablement, lab exchange, or PHI behavior.
