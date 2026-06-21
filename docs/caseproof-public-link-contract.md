# CaseProof Public-Link Contract

Generated: 2026-06-20

Status: Pure contract only. This pure contract does not issue, redeem, persist, render, email, text, or expose any link. No route, web client, UI, config flag, migration, storage, token generation, public access, send path, lab exchange, production enablement, AI/model call, upload, or PHI behavior is implemented.

## Purpose

The contract answers one future planning question without creating a public surface:

```text
Could this unmanaged-lab response flow become eligible for a future no-login link after the later runtime gates exist?
```

The answer is advisory only. Even an `eligible_draft` result keeps every operational switch false:

```text
linkIssuanceAllowed: false
publicAccessEnabled: false
urlGenerated: false
persistenceAllowed: false
sendAllowed: false
```

## Allowed Purposes

Only unmanaged-lab response purposes are represented:

- `unmanaged_lab_acknowledgement`
- `unmanaged_lab_missing_info_response`
- `unmanaged_lab_return_date_response`

The contract intentionally excludes CaseProof-to-CaseProof exchange, in-house workflows, file upload, AI review, case-packet rendering, and production approval.

## Eligibility Inputs

The pure evaluator accepts only:

- a boolean planning input indicating public links are enabled for this evaluation;
- a boolean planning input indicating standing permission has already been recorded for public-link behavior;
- an already-validated account scope;
- an already-built CaseProof routing decision;
- one allowed purpose;
- a short TTL in minutes.

These inputs are plain values for contract tests. They are not config flags, route parameters, URL state, persisted records, generated tokens, credentialed URLs, or web client arguments.

## Required Controls

An eligible draft must still carry the controls a future implementation must satisfy:

- single purpose;
- short lived;
- revocable;
- rate limited;
- metadata-only audit;
- no-index/no-cache response posture;
- no PHI in path, query, fragment, preview text, or metadata;
- staff review before issue.

The current slice proves those controls as reason codes only. It does not create enforcement middleware, headers, audit rows, revocation tables, or rate limits.

## Fail-Closed Rules

The evaluator returns `disabled_not_available` unless the pure planning input marks public links enabled. It returns `blocked` for:

- missing standing permission;
- invalid account scope;
- non-doctor-office account scope;
- source-account mismatch between account scope and routing decision;
- invalid routing decision;
- unsupported purpose;
- missing or out-of-range TTL;
- CaseProof lab exchange candidates;
- in-house lab paths;
- unmanaged paths that are not manual-packet routes;
- missing-info response purposes without a missing-info draft.

All blocked and disabled results keep link issuance false.

## Non-PHI Result Shape

The result contains only controlled status, purpose, TTL, boolean safety flags, required controls, and reason codes. It must not contain:

- URLs;
- public link tokens;
- credentialed URLs;
- request or response payloads;
- patient identifiers beyond already-safe synthetic IDs in the caller-owned routing decision;
- notes, OCR, AI output, attachment names, images, file bytes, contact details, or free text.

## What This Slice Does Not Implement

This slice does not add:

- `CASEPROOF_PUBLIC_LINKS_ENABLED` config parsing;
- production preflight or PHI gate changes;
- backend routes;
- unauthenticated or public endpoints;
- web routes, links, buttons, or API client methods;
- database tables, migrations, or persistence;
- token generation, token validation, or URL construction;
- audit rows;
- revocation;
- rate limiting;
- email, SMS, portal messaging, or automatic send behavior;
- lab exchange, lab acceptance, or status events;
- attachments/photos;
- AI/model calls;
- production flag enablement;
- PHI behavior.

## Next Gate

The next standing-approved runtime gate after this pure contract is the Attachment/photo contract. Actual no-login/public-link issuance remains a later runtime implementation gate and must add disabled/default-false behavior, route manifest proof, no-cache/no-index headers, audit/revocation/rate-limit proof, token handling proof, and PHI-safe response tests before any public access exists.
