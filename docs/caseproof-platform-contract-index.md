# CaseProof Platform Contract Index

Generated: 2026-06-18

This inventory lists the CaseProof platform contracts now available under `sync-backend/src/platform`. Most remain discoverability and planning contracts only. The account-scope endpoint now consumes only the account-scope validator and read-only account store contract through a disabled-by-default backend route; the account-scope selection contract is pure and unwired. No platform module is wired into account switching UI, auth changes, public links, sending, uploads, AI execution, writes, production flag enablement, or production PHI behavior.

| Module | Purpose | Runtime wired? | Main tests | Future use | Safety notes |
|---|---|---|---|---|---|
| `accountIsolation` | Validates explicit account scope and rejects cross-account, VA/commercial, and demo/production mixing. | Account-scope endpoint only | `platformAccountIsolation.test.ts` | Account-scoped runtime gates and persistence design. | Fails closed; display labels must never prove identity. |
| `labRouting` | Evaluates unmanaged, CaseProof, and in-house lab routing eligibility from scoped synthetic inputs. | No | `platformLabRouting.test.ts` | Future lab directory settings and exchange preflight. | VA external exchange requires explicit owner approval; in-house stays internal. |
| `casePacket` | Defines the neutral `CasePacket` shape plus completeness and exchange-eligibility checks. | No | `platformCasePacket.test.ts` | Universal packet preview, manual packet generation, and later exchange inputs. | Completeness is not approval; every packet remains human-reviewed. |
| `cdlCasePacketAdapter` | Projects existing CDL case records into neutral CaseProof packets without changing CDL source models. | No | `platformCdlCasePacketAdapter.test.ts` | Future adapter layer between current CCM cases and CaseProof packets. | Patient display keys remain display-only; lab names do not prove lab identity. |
| `caseRequirementTemplates` | Provides deterministic crown, bridge, and implant crown requirement templates. | No | `platformCaseRequirementTemplates.test.ts` | Checklist-driven packet review and missing-info workflows. | Templates are metadata contracts, not clinical or production approval. |
| `casePacketReview` | Applies a template to a packet and can draft a missing-info request result. | No | `platformCasePacketReview.test.ts` | Human-reviewed missing-info hold and manual packet workflows. | Drafts are not sent automatically and do not approve production. |
| `aiCasePacketReview` | Defines inert AI-review input/output, evidence, confidence, and not-run contracts. | No | `platformAiCasePacketReview.test.ts` | Future AI-assisted review display and strict runtime gates. | No model calls; non-diagnostic; human review required for every result. |
| `labDirectory` | Normalizes lab identities into verified CaseProof, unmanaged, or in-house directory entries. | No | `platformLabDirectory.test.ts` | Verified-lab lookup, manual lab selection, and exchange preflight. | Display names are untrusted; pending, revoked, inactive, or unverified labs are not exchange-ready. |
| `labDirectoryPersistenceContract` | Defines the future `caseproof_lab_directory_entries` row shape and pure row-to-entry mappers. | No | `platformLabDirectoryPersistenceContract.test.ts` | Future schema-only lab directory migration and later read-only store implementation. | No SQL, store adapter, routes, UI, writes, or PHI behavior; display names remain untrusted and soft-deleted rows are never active. |
| `labDirectoryApiDto` | Maps valid lab-directory entries into the future minimized internal API DTO. | No | `platformLabDirectoryApiDto.test.ts` | Future read-only lab-directory routes and web display planning. | Exactly eight fields; no account IDs, raw rows, case packets, routing decisions, attachments, OCR, AI output, or PHI behavior. |
| `labDirectoryApiPolicy` | Defines the pure policy decision for future read-only lab-directory list/detail API routes. | No | `platformLabDirectoryApiPolicy.test.ts` | Future internal API routes after exact owner approval. | Preserves disabled 404 before auth, requires authenticated actor and active account scope when enabled, rejects client account/user spoofing fields, and does not authorize lab exchange, writes, public links, or PHI behavior. |
| `caseProofRoutingDecision` | Combines account scope, lab directory, packet, and template review into a conservative routing decision. | No | `platformCaseProofRoutingDecision.test.ts` | Future runtime gate that explains why a packet is manual-only, draft-missing-info, internal, or exchange-candidate. | Always human-reviewed; autonomous send and production approval remain forbidden. |
| `accountPersistenceContract` | Defines account, membership, lab directory, packet, requirement, draft, routing, audit, denylist, and migration-phase contracts. | No | `platformAccountPersistenceContract.test.ts` | Schema-only CaseProof persistence design and owner approval checkpoints. | Registry order is not migration order; Phase 1 SQL is accounts and memberships only. |
| `caseProofAccountStoreContract` | Defines read-only account store interfaces and pure DB-row-to-contract mappers for Phase 1 account rows. | Account-scope endpoint only | `platformAccountStoreContract.test.ts`; `platformAccountStoreMemory.test.ts`; `platformPostgresAccountStore.test.ts`; `caseproofPostgresAccountStoreBoundary.test.ts`; `caseproofAccountScopesEndpointStaticBoundary.test.ts` | Future account repository and authorization design. | Memory proof is test-only under `tests/helpers`; the Postgres adapter is read-only; the only runtime consumer is the disabled account-scope endpoint; no auth integration changes, writes, UI, or production enablement. |
| `accountScopeSelection` | Defines pure accountId-only selection of one available account scope for future active-account design. | No | `platformAccountScopeSelection.test.ts` | Future active-account selection gate before any web/runtime switcher. | Not account switching yet; no default account is auto-selected; display names are not identity; duplicate/invalid scope lists fail closed; selected scopes do not authorize case, lab, packet, routing, or PHI access. |

## Discoverability Export

`sync-backend/src/platform/index.ts` re-exports only the pure modules above. The read-only Postgres adapter lives at `sync-backend/src/platform/caseProofPostgresAccountStore.ts` and is intentionally not exported through this pure barrel. The barrel is not imported by runtime routes or services. `platformIndex.test.ts` verifies that the barrel imports expected helpers and directly references no runtime route, server, app, config, database, migration, auth, email, SMS, upload, or storage surface. `caseproofPostgresAccountStoreBoundary.test.ts` additionally proves the Postgres adapter remains outside the barrel and is wired only through app startup for the disabled account-scope endpoint. `platformAccountScopeSelection.test.ts` proves the account-scope selection contract remains out of runtime routes, app startup, web client code, and UI code. `platformLabDirectoryPersistenceContract.test.ts` proves the lab-directory row mapper remains pure, creates no SQL, and is not imported by runtime source. `platformLabDirectoryApiDto.test.ts` proves the DTO mapper remains pure, minimized, account-ID-free, SQL-free, route-free, web-client-free, and runtime-unwired. `platformLabDirectoryApiPolicy.test.ts` proves the future API policy remains pure, route-free, web-free, account-bound, 404-before-auth preserving, and runtime-unwired.

`sync-backend/tests/helpers/memoryCaseProofLabDirectoryStore.ts` is a Slice 38 test-only memory proof for the lab-directory mapper. It is intentionally not listed as a production platform module, not exported through `sync-backend/src/platform/index.ts`, and not imported by runtime source. `platformLabDirectoryMemory.test.ts` proves the helper accepts only synthetic fixture rows, preserves account boundaries, fails closed on duplicate/invalid/deleted rows, and still leaves `019_caseproof_lab_directory.sql` uncreated.

## Future Runtime Gate Ladder

The remaining ladder is not started except for the approved disabled account-scope endpoint. Future work should remain docs/TODO-contract first until reviewed:

1. Account isolation persistence design.
2. Schema-only migration plan.
3. Production preflight and PHI gate additions.
4. Admin-only synthetic route proof.
5. Read-only internal web proof: complete narrowly as Settings-only scope display.
6. Active account selection runtime/web integration design.
7. Human-review UI proof.
8. No-login/public-link contract.
9. Attachment/photo contract.
10. AI runtime gate.
11. Limited pilot gate.

Do not use this index to bypass those gates. A module being exported here means it is importable for future planning and tests, not enabled for production behavior.
