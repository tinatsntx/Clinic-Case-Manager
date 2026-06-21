# CaseProof Verified Lab Onboarding And Live Lookup Plan

Generated: 2026-06-20

Status: Planning gate only. This document does not perform live lookup, onboard labs, verify labs, write data, register routes, create UI, change auth, enable production flags, send cases, exchange with labs, issue public links, upload/store attachments, call AI, or create PHI behavior.

## Purpose

Before any CaseProof lab can receive structured exchange traffic, the platform needs a narrow verified-lab onboarding and live-lookup gate. This planning slice defines the required proof without adding runtime behavior.

The future gate must answer one metadata-only question:

```text
Can the active doctor-office account safely resolve this selected lab-directory entry to one verified, active, linked CaseProof lab identity?
```

An affirmative lookup result would still be advisory. It would not be send permission, lab acceptance, public-link approval, attachment approval, AI approval, pilot start, production approval, or PHI approval.

## Required Lookup Inputs

A future implementation must derive every trust boundary server-side:

- authenticated actor from the backend auth context;
- exactly one active account membership for the actor;
- active account kind from the account store, not from the client;
- lab-directory entry ID from an allowlisted path or query parameter;
- lab-directory row from `caseproof_lab_directory_entries`;
- current connection and verification state from the row at lookup time.

The client must not be allowed to supply:

- `accountId`;
- `activeAccountId`;
- `createdByAccountId`;
- `linkedCaseProofAccountId`;
- `userId`;
- account kind;
- lab verification state;
- lab connection state;
- route or send approval.

## Required Verified Lab Identity

A future live lookup can treat a lab as a verified CaseProof lab only when all of these facts are true at the same time:

- the active account is a doctor-office account;
- the active account has exactly one valid active actor membership;
- the lab row is not deleted;
- `created_by_account_id` matches the active account ID;
- `entry_kind` is `caseproof_lab`;
- `connection_status` is `active`;
- `caseproof_verification_status` is `verified`;
- `linked_caseproof_account_id` is present;
- the linked account is a dental-lab account in good standing;
- the row is not synthetic for a non-demo account;
- the source account is not a VA clinic unless a separate VA external-exchange owner/legal gate has approved the exact route.

Display name is never identity. A display-name match, rename, cached DTO, search result, or staff-entered lab name must not prove verification.

## Fail-Closed Rules

A future live lookup must return blocked or not found when any boundary is missing or ambiguous:

- missing authenticated actor;
- missing active account;
- duplicate or ambiguous active memberships;
- invalid or client-supplied account scope;
- invalid lab entry ID;
- missing lab row;
- duplicate active row match;
- deleted row;
- foreign-created row;
- pending, revoked, inactive, blocked, unmanaged, or in-house lab row;
- missing linked CaseProof account;
- linked account kind mismatch;
- synthetic row outside demo-only proof;
- VA external exchange without a separate owner/legal gate;
- stale lookup version or connection-state mismatch;
- any attempt to treat `seamless_exchange_candidate` as send, acceptance, or production approval.

Blocked results should use metadata-safe reason codes and must not echo raw rows, patient data, notes, OCR text, credentialed URLs, public URLs, attachment names, prompts, model responses, or free-form PHI.

## Non-PHI Result Shape

A future lookup result should be minimized to:

- status;
- safe reason codes;
- selected lab-directory entry ID;
- active source account ID for backend audit only;
- linked CaseProof lab account ID for backend policy only;
- current connection status;
- current verification status;
- stale-version or ambiguity reason codes;
- false operational approvals.

Any web response must stay smaller than the backend policy result. The existing lab-directory DTO omits account IDs and linked lab account IDs; a future lookup response must not expand that shape without a separate reviewed route/API gate.

## What This Slice Does Not Implement

This slice does not add:

- runtime lookup logic;
- lab onboarding workflow;
- lab verification workflow;
- route registration;
- API client methods;
- web UI;
- account switching;
- auth or role enforcement changes;
- database migrations;
- writes, upserts, seeds, or audit rows;
- production preflight or PHI gate changes;
- feature flags;
- lab exchange;
- lab acceptance;
- status events;
- sends;
- public/no-login links;
- file upload, download, preview, or storage;
- AI/model calls;
- production PHI behavior.

## Next Gate

After this planning gate, the next safe implementation candidate is external exchange and send gate planning. That next slice must remain planning-only until it separately proves no autosend, no lab acceptance, no public access, no PHI payload exposure, no route/write enablement, and no production flag enablement.
