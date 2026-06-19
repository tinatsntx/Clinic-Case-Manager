# CaseProof Account Persistence Contract

Generated: 2026-06-18
Updated: 2026-06-19

Status: contract and test planning plus approved Phase 1 schema-only SQL. Phase 1 SQL exists as `018_caseproof_accounts.sql`. A disabled `CASEPROOF_ACCOUNTS_ENABLED` config/preflight/PHI-gate guard exists, but no runtime routes, UI, auth behavior, account reads, account writes, or storage behavior is created or enabled by this document.

This document defines the future persistence row contract that mirrors the pure schemas in `sync-backend/src/platform/accountPersistenceContract.ts`. It is not a migration runbook and does not authorize production PHI use.

## Migration Phase Map

Registry order is not migration order. `caseProofPersistenceRowSchemas` lists every future row contract for discoverability, but future SQL must still follow the reviewed phase ladder below.

| Phase | Future rows | Boundary |
|---:|---|---|
| 1 | `accounts`, `account_memberships` | Account identity and membership only. Phase 1 SQL may create only `accounts` and `account_memberships`. |
| 2 | `lab_directory_entries` | Lab identity metadata after account rows exist. |
| 3 | `case_packets` | Safe additive packet projections after account and lab boundaries are reviewed. |
| 4 | `case_packet_requirements`, `missing_info_drafts`, `routing_decisions` | Human-review metadata after packet storage boundaries are reviewed. |

Any future migration filename matrix must preserve this ordering. A first CaseProof SQL migration that includes lab, packet, requirement, draft, routing, attachment, AI, public-link, route, config, seed, or production gate behavior is out of scope.

## Row Contracts

| Future row | Ownership and account boundary | PHI sensitivity | First-phase excluded fields | Required audit fields | Restore-drill impact |
|---|---|---|---|---|---|
| `accounts` | `accountId`, explicit `accountKind`, status, display name, synthetic flag, timestamps. Display name is never identity proof. | Low by itself; account names can still be sensitive business metadata. | Billing, public marketplace profile, contact enrichment, phone, email, address, credentials, tokens. | actor ID, account ID, action, status code, changed field names, reason codes. | Count rows by account kind and synthetic flag only. |
| `account_memberships` | `membershipId`, `accountId`, explicit `accountKind`, `userId`, role, status, synthetic flag, timestamps. Membership kind must match the account row. | Medium because it reveals organizational access. | IdP tokens, session payloads, passwords, personal profile enrichment, free-text notes. | actor ID, account ID, membership record ID, role/status change, reason code. | Count memberships by status and role only. |
| `lab_directory_entries` | `accountId`, `labId`, entry kind, connection status, CaseProof verification status, owning account, linked CaseProof account, created-by account. Display name is untrusted. | Medium; lab relationships can reveal business operations. | Real credentialed URLs, phone, email, physical address, onboarding claims, public profile payloads. | actor ID, account ID, lab ID, connection/verification state, changed field names. | Count by entry kind, connection status, verification status, and synthetic flag. |
| `case_packets` | `accountId` must equal `sourceAccountId`; `targetLabId` never overrides source scope. | High once real cases are allowed. | Raw photos, OCR, notes, full patient names, patient IDs, attachment bytes, AI prompts/responses, public-link tokens. | actor ID, source account ID, packet ID, action, status code, safe reason codes. | Count packets by status, source account, target lab, and synthetic flag only. |
| `case_packet_requirements` | `accountId` and `sourceAccountId` must match; row belongs to packet and template requirement. | Medium to high depending on requirement state. | Free-text waiver notes, clinical notes, raw evidence excerpts, attachment names, diagnosis, treatment plan. | actor ID, source account ID, packet ID, requirement key, status, waiver reason code. | Count requirement statuses by packet/account only. |
| `missing_info_drafts` | `accountId` and `sourceAccountId` must match; row belongs to packet and target lab. | High once real cases are allowed. | Message text, raw AI text, public links, send state, sent timestamps, attachments, OCR, photos. | actor ID, source account ID, draft ID, packet ID, draft state, missing requirement keys. | Count draft-only rows by account and packet; do not dump previews. |
| `routing_decisions` | `accountId` and `sourceAccountId` must match; target lab and routing mode remain advisory metadata. | Medium; reason codes must stay metadata-only. | Authorization, production approval, send payloads, route claims, free-text reasons, raw PHI. | actor ID, source account ID, decision ID, packet ID, status, reason codes. | Count decisions by status and reason-code bucket only. |

## Required DB Invariants

- Add database-level foreign keys for every parent-child relationship once tables exist.
- Scope unique keys by account where record identity can repeat across accounts.
- Check `account_kind`, membership role, status, draft state, routing mode, verification status, and reason-code values at the database boundary.
- Require `account_id` on every table or a parent relation that cannot resolve without account scope.
- Require `case_packets.account_id = case_packets.source_account_id`.
- Require requirement, draft, and routing rows to match their packet source account.
- Require membership account kind to match the parent account row.
- Require CaseProof lab exchange candidates to use active, verified, linked lab account identity before any future exchange route can exist.
- Keep demo/synthetic rows from becoming production routeable through label, display-name, repair, import, upsert, restore, or migration paths.
- Use metadata-only audit actions. If CaseProof audit actions are added later, the latest audit-action constraint must be an append-only superset and must not include PHI-bearing action names.

## Denylisted Future Row Keys

First-phase CaseProof persistence must reject field names that could store raw PHI, payloads, credentials, tokens, URLs, files, photos, OCR, AI text, or free-text notes:

`patientName`, `patientFullName`, `patientFirstName`, `patientLastName`, `patientIdentifier`, `patientId`, `dob`, `dateOfBirth`, `ssn`, `phone`, `email`, `address`, `physicalAddress`, `notes`, `clinicalNotes`, `caseNotes`, `rxInstructionsRaw`, `chartingNotesRaw`, `diagnosis`, `treatmentPlan`, `waiverReason`, `reasonText`, `messageText`, `payload`, `rawPayload`, `rawText`, `ocrText`, `rawOcrText`, `imageBase64`, `imagePayload`, `photo`, `cardPhoto`, `attachment`, `attachments`, `attachmentBytes`, `attachmentFilename`, `fileBytes`, `fileData`, `storageRef`, `storageUri`, `fileUrl`, `aiPrompt`, `aiResponse`, `rawAiResponse`, `modelOutput`, `credentialedUrl`, `publicLinkToken`, `accessToken`, `refreshToken`, `idToken`, `password`, `portalPassword`, `sessionPayload`, `apiKey`, `secret`.

Synthetic-only minimized fields are scoped IDs, enums, timestamps, booleans, counts, reason codes, and bounded display labels such as `patientDisplayKey`, `providerName`, `doctorCaseId`, `caseType`, `product`, `tooth`, `shade`, and `requestedReturnDate`. These are metadata-only contract fields, not permission to store real PHI after migration. Production PHI use remains blocked until a later owner-approved PHI gate and runtime slice explicitly allow the exact data class.

Audit, validation errors, logs, previews, and restore-drill proof must remain count/status/reason-code only. They must not echo raw images, OCR, notes, prompts, responses, file bytes, credentialed URLs, tokens, payloads, or real patient identifiers.

## Migration Readiness Checklist

Before any later CaseProof SQL migration exists, the future slice must record:

- intended owner for the migration and rollback;
- exact account boundary for every table;
- PHI sensitivity for every column;
- first-phase excluded fields and denylist tests;
- required metadata-only audit fields;
- restore-drill count impact and rollback path;
- phase-to-filename matrix;
- database-level foreign-key/check/unique invariants;
- proof that no runtime routes, UI, auth, config, preflight, attachment, AI, public-link, send, or production PHI behavior is included.

This contract stops at the Phase 1 account/membership schema boundary. A later migration slice needs separate owner approval and must keep runtime behavior disabled unless that future approval explicitly says otherwise.
