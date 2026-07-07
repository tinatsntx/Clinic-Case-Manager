# CaseProof Postgres Lab Directory Store Boundary

Generated: 2026-06-20

Status: tests and documentation hardening for the approved read-only Postgres lab-directory store. The store is now wired only through the approved disabled-by-default internal read-only backend route; the approved web display reaches it only through that route. This boundary does not add auth behavior changes, runtime writes, seed data, production flag enablement, public or no-login links, lab exchange, uploads or storage, AI/model calls, case packet behavior, missing-info behavior, routing-decision behavior, or PHI behavior.

## Boundary Summary

The store exists in `sync-backend/src/platform/caseProofPostgresLabDirectoryStore.ts`.

It is read-only. It exposes only:

- `getLabDirectoryEntryById(createdByAccountId, entryId)`;
- `listLabDirectoryEntriesForAccount(createdByAccountId)`;
- `listSelectableLabDirectoryEntriesForAccount(createdByAccountId)`.

The store is wired only through `sync-backend/src/app.ts` and `sync-backend/src/routes/caseProofLabDirectory.ts` for the approved internal read-only route. It is not imported by other backend routes, services, database connection/type files, or web runtime files. The approved web display reaches it only through the disabled-by-default read-only backend route and has no write route, lab-exchange route, public/no-login route, or public URL.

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

No production enablement exists. `CASEPROOF_LAB_DIRECTORY_ENABLED` remains default false and required-false in production preflight and PHI production gate checks. The approved route returns 404 before auth while disabled.

No PHI behavior exists. The store returns minimized lab-directory metadata mapped through existing pure mappers and does not expose patient, case, OCR, payload, token, attachment, message, or audit body fields.

## Static Guard

`sync-backend/tests/caseproofPostgresLabDirectoryStoreBoundary.test.ts` proves:

- the store file exists and is wired only through app plus the approved read-only backend route;
- lab-directory route strings appear only in the approved backend route/app surfaces and not in web, script, native iOS `Sources`, or `Supporting` runtime surfaces;
- the store source contains no write-style method or SQL tokens;
- the store source contains no `SELECT *`;
- the store source targets only `caseproof_lab_directory_entries`;
- the store source does not touch case packet, requirement, missing-info, or routing-decision tables;
- the store source uses explicit columns and account-bound predicates;
- the disabled lab-directory flag remains scoped to the approved backend route;
- negative assertions report only offending file paths and matched tokens.

`sync-backend/tests/platformPostgresLabDirectoryStore.test.ts` separately proves runtime behavior against a queued query client, including account-bound detail lookup, deleted-row exclusion, invalid-row fail-closed behavior, foreign-row exclusion, duplicate-ID fail-closed behavior, display-name non-identity across accounts, selectable/manual/seamless pure semantics, frozen defensive copies, and PHI/payload field denial.

## Next Layer

The internal read-only API routes are implemented, route-gated, and remain disabled by default:

```http
GET /v1/caseproof/lab-directory
GET /v1/caseproof/lab-directory/:entryId
```

They use `CASEPROOF_LAB_DIRECTORY_ENABLED`, require authenticated actor and active account scope when enabled, call only this read-only store, return minimized DTOs, and add no writes, production enablement, lab exchange, public/no-login links, or PHI behavior.

The approved read-only Settings web display/client now reaches those routes only through the minimized, no-argument API client. The Dashboard may expose only the compact `Open CaseProof module` shortcut and does not consume lab-directory DTOs. The synthetic lab-directory acceptance smoke checks are implemented as test-only proof, preserving the exact smoke-check approval phrase as an audit anchor while keeping production enablement, writes, lab exchange, public links, uploads/storage, AI/model calls, and PHI behavior out of scope. The Settings-only synthetic human-review UI proof is implemented separately with local reviewer choices only. The no-login/public-link contract is implemented separately as a pure non-issuance contract. The attachment/photo contract is implemented separately as a pure non-storage contract. The AI runtime gate is implemented separately as a pure non-invocation contract. The next ladder item is the Limited pilot gate.
