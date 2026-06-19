# CaseProof Account Persistence Plan

Generated: 2026-06-18

Status: planning only. No tables, migrations, storage seams, routes, config, UI, or production PHI behavior are created by this document.

Companion contract: `docs/caseproof-account-persistence-contract.md` defines the schema-design-only row contracts, denylisted first-phase field names, migration phase map, and no-SQL guard tests. That contract is not permission to create SQL or runtime behavior.

## Account Boundary Principles

- Tina's VA clinic account must remain separate from commercial doctor-office accounts, lab accounts, demo accounts, and platform admin accounts.
- Account membership proves access only within the scoped account; display names, lab names, and patient display keys never prove identity or access.
- Every runtime request must choose exactly one active account context before reading or writing CaseProof records; missing account scope means no access.
- Users may eventually have memberships in multiple accounts, but switching accounts must clear route-sensitive state such as selected lab, packet, draft, decision, and upload/AI context.
- Demo and synthetic rows must remain distinguishable from production rows.
- Cross-account comparison is allowed only through explicit, reviewed connection contracts.
- Platform admin access must be operationally scoped and audited; it must not silently bypass account membership rules.

## Future Persistence Concepts

| Concept | Purpose | Account boundary | PHI sensitivity | VA data? | Commercial data? | Synthetic/demo separation required? | Row-level audit required? | Exclude at first |
|---|---|---|---|---|---|---|---|---|
| `accounts` | Represents VA clinic, doctor office, dental lab, demo, and platform-admin account containers. Future columns should include account kind, status, display label, and synthetic/demo marker. | Owns records through `accountId`; account kind is explicit and display label is not identity proof. | Low by itself, but account names can be sensitive business data. | Yes, as its own account kind. | Yes, as separate account kinds. | Yes. | Yes for create/update/disable. | Billing, marketplace profile, public listing, real lab onboarding automation. |
| `account_memberships` | Maps users to accounts and roles/status in a many-to-many relationship. A user may have multiple memberships, but each request chooses one active membership. | Scoped by `accountId` plus user identity and active role. | Medium because membership reveals organizational relationship. | Yes, never mixed with commercial memberships. | Yes, separate rows only. | Yes. | Yes for role changes and revocation. | Raw IdP tokens, session payloads, password data, personal profile enrichment. |
| `lab_directory_entries` | Stores unmanaged, verified CaseProof, or in-house lab directory candidates with entry kind, connection status, verification status, owning account, linked CaseProof account, created-by account, and synthetic flag. | Created by or owned by a scoped account; external exchange requires active, verified, linked connection state. | Medium; display names and contact metadata can reveal business relationships. | Yes, but external exchange remains owner-gated. | Yes, separate from VA entries. | Yes. | Yes for verification, connection, and disablement. | Real credentialed portal details, public marketplace data, unverified onboarding claims. |
| `case_packets` | Stores additive neutral packet projections from existing CDL records, not a CDL rename or refactor. Future fields should include source account, target lab identity, routing mode, safe patient display key, provider/case/product/tooth/shade/return-date fields, status, and timestamps. | `sourceAccountId` required; `targetLabId` cannot override source scope. | High once real cases are allowed. | Yes only inside the VA account. | Yes only inside the commercial source account. | Yes. | Yes for create, review, export, hold, and route decisions. | Raw photos, OCR dumps, full notes, raw AI responses, attachment bytes, public-link tokens. |
| `case_packet_requirements` | Stores deterministic requirement keys and statuses: missing, received, waived, or not-applicable. Waivers need reasons. Photo or scan requirements are evidence expectations only, not upload/storage approval. | Belongs to a packet and inherits source account. | Medium to high depending on requirement text and status. | Yes through parent packet. | Yes through parent packet. | Yes. | Yes for status changes and waivers. | Free-text clinical notes, raw evidence excerpts, diagnosis/treatment-plan language, attachment payloads. |
| `missing_info_drafts` | Stores draft-only, human-reviewed missing-info objects with source/target account IDs, packet/template IDs, missing requirement keys, safe generic message preview, and a draft-only send state. | Belongs to a packet and source account; destination lab must be scoped by directory/connection. | High when real cases are allowed. | Yes only after owner-approved VA exchange scope. | Yes only after account/lab gate. | Yes. | Yes for draft, edit, future explicit send, cancel, and response. | Automatic send, unreviewed AI text, raw image/OCR evidence, public access by default, email/SMS/portal behavior. |
| `routing_decisions` | Records only safe routing metadata and reason codes if persisted at all. It must preserve `humanReviewRequired=true`, `autonomousSendAllowed=false`, and `productionApprovalAllowed=false`. | Source account plus target lab identity must match packet and directory entry. A candidate decision is not authorization or sending. | Medium; reason codes should stay metadata-only. | Yes inside VA scope, but external exchange remains gated. | Yes inside commercial scope. | Yes. | Yes for decision generation and override. | Authorization decisions, production approval, autonomous send, raw PHI details in reason text. |

## Minimum Persistence Invariants

- Every future table needs `accountId` or a parent relation that cannot be resolved without account scope.
- Every future query must include account scope before returning rows.
- Every cross-account relation must name both sides and the connection state.
- VA external exchange must default to blocked unless a narrow owner-approved policy says otherwise.
- Dental-lab accounts may see only explicitly shared packets for connected cases; they do not inherit clinic account visibility.
- Demo/synthetic rows must never become production routeable by label changes alone.
- Audit events must be metadata-only: IDs, action names, result codes, counts, and safe reason codes rather than raw packet contents.
- Audit should include actor, membership role, account ID, relevant source/target account IDs, record type/id, action, changed field names, decision reason codes, and timestamps.

## First-Phase Exclusions

The first persistence phase must not store attachment bytes, card photos, raw OCR, raw AI prompts/responses, credentialed URLs, access tokens, passwords, portal credentials, automatic-send payloads, public-link secrets, raw clinical notes, free-text packet dumps, or full backup packages.

Waiver persistence must use metadata-only reason codes rather than free-text waiver notes until a later PHI-reviewed slice explicitly approves any broader field.
