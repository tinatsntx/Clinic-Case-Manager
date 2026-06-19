# CaseProof Account-Scoped Authorization Plan

Generated: 2026-06-19

Status: docs and static guards only. This plan designs future CaseProof account-scoped authorization, but does not implement auth integration changes, account-scoped case filtering, backend account-scoped requests, routes, UI, account switching, persistence, config changes, feature flags, writes, migrations, production flag enablement, platform-admin surfaces, public links, lab exchange, attachments, AI/model calls, or PHI behavior.

## Purpose

The current CaseProof account-scope endpoint proves only that an authenticated actor can discover minimized active memberships. It is not authorization for cases, lab exchange, case packets, writes, platform-admin behavior, or PHI access.

Future account-scoped authorization must decide whether an authenticated actor can act inside a specific CaseProof account boundary. That decision must be made on the backend from verified actor identity plus active membership data. It must not trust display names, client-selected active account state, request query/body account IDs by themselves, route state, storage, browser state, or frontend UI.

## Current Baseline

- `GET /v1/caseproof/account-scopes` is disabled by default behind `CASEPROOF_ACCOUNTS_ENABLED`.
- When enabled, it uses the existing authenticated actor from `requireRole(config, "viewer")`.
- It lists active memberships for `request.actor!.id`.
- It returns only `accountId`, `accountKind`, `userId`, and `membershipRole`.
- It does not authorize cases, writes, lab routing, packet access, uploads, AI, or production PHI.

The Slice 32 web helper is also not authorization. It is pure, in-memory, and unwired. A selected frontend account can become a future request input only after backend authorization independently proves the actor's active membership for that account.

## Authorization Principles

Future account-scoped authorization must:

- derive actor identity only from backend-verified auth;
- use the authenticated actor user ID, never a user ID from request query, body, params, storage, or URL state;
- require an active non-deleted membership for the requested account;
- require the parent account to be active and non-deleted;
- require membership `accountKind` to match parent account kind;
- require membership synthetic/demo state to match parent account synthetic/demo state;
- preserve Tina's VA account as `va_clinic` and never downgrade it to `doctor_office`;
- keep doctor-office, dental-lab, demo, VA, and platform-admin account kinds separate;
- fail closed on missing, duplicate, ambiguous, inactive, deleted, mismatched, or invalid memberships;
- treat display name as presentation only, never identity or permission input;
- treat frontend active-account state as advisory request context only, never as authorization;
- return minimized authorization decisions that do not include patient, case, lab, packet, attachment, OCR, AI, raw-row, or PHI fields.

## Actor Identity And Spoofing Boundaries

Production account authorization must use backend-verified actor identity:

- OIDC mode must derive actor ID and role from a JWT verified against configured issuer, audience, and JWKS.
- Production issuer and JWKS URLs must remain HTTPS.
- `OIDC_MFA_CLAIM` requires an exact `OIDC_REQUIRED_MFA_VALUE` when configured.
- Token mode remains limited to synthetic staging or narrow service use.
- Dev headers such as `x-dev-user` and `x-dev-role` are not production identity.
- Future account-scoped authorization must not accept `x-user-id`, `x-account-id`, `x-caseproof-account-id`, or similar spoofable headers as authorization proof.

## Future Membership Role Matrix

The first runtime authorization design should start with this account-local matrix. It is a design target only; it does not enable permissions.

| Membership role | Future read scope | Future write scope | Account admin scope |
|---|---|---|---|
| `viewer` | Read account-scoped, minimized case/workflow views after case-scope schema exists. | None. | None. |
| `operator` | Viewer scope plus operational queues after case-scope schema exists. | Future account-scoped workflow updates only after separate route/write approval. | None. |
| `admin` | Operator scope. | Future account-scoped workflow updates only after separate route/write approval. | Future account settings only after separate UI/route approval. |
| `owner` | Admin scope. | Future account-scoped workflow updates only after separate route/write approval. | Future owner settings and membership management only after separate write approval. |

No role grants public links, lab exchange, attachments, AI/model calls, automatic sending, production PHI access, or cross-account visibility by itself.

## Platform Admin Boundary

`platform_admin` must be a distinct account kind and not a blanket bypass.

Future platform-admin behavior requires a separate owner-approved design before implementation. It must define:

- which platform-admin membership grants access;
- whether access is metadata-only or PHI-bearing;
- whether support/break-glass reason capture is required;
- audit metadata shape;
- account selection and account-kind constraints;
- how VA account separation remains protected.

Until then, platform-admin membership must not imply cross-account case access, case filtering, lab exchange, writes, production support access, or PHI visibility.

## Future Backend Authorization Plan Prerequisites

This slice does not approve any account-scoped backend route, flag, request shape, or disabled-route behavior.

A later owner-approved implementation plan must name the exact routes and account-scoped resources, then prove the following before any runtime route or authorization enforcement exists:

- require existing route auth first;
- document the exact account-context input shape;
- ignore user ID supplied by clients;
- validate requested account ID as an account ID, not a display name;
- call a read-only membership lookup for the authenticated actor and requested account;
- fail closed if the lookup returns null or ambiguous data;
- return 403 or 404 without revealing whether another user's account exists;
- define disabled behavior and any default-false flag only in that later approved implementation plan;
- use account-scoped database predicates before returning case/workflow data;
- include tests proving no unscoped fallback query exists.

## Account-Scoped Case Access Prerequisites

Account-scoped case visibility is not approved yet.

Before any case route can use account authorization, a later slice must separately approve and prove:

- an account boundary column or join for the relevant case records;
- migration and backfill plan using synthetic proof first;
- restore-drill count impacts;
- query predicates that require account ID and actor membership;
- no fallback to unscoped case lists;
- conflict behavior when a case has no account scope;
- VA account isolation with synthetic fixtures;
- production/PHI gate review.

## Logging And Audit

Future authorization logging must stay metadata-only:

- route name, method, safe status code, and count summaries are acceptable;
- raw request bodies, patient identifiers, case notes, photos, OCR, AI output, raw database rows, JWTs, tokens, credentialed URLs, or PHI are not acceptable;
- denied authorization should not reveal another account's existence to the caller.

## Required Future Tests

Future implementation-plan tests must include:

- OIDC actor identity is derived from verified issuer, audience, JWKS, and configured claims;
- spoofed account/user headers are ignored or rejected;
- client-supplied user ID is ignored;
- display name cannot authorize access;
- missing membership fails closed;
- duplicate or ambiguous active memberships fail closed;
- deleted membership fails closed;
- inactive account fails closed;
- account-kind mismatch fails closed;
- synthetic/demo mismatch fails closed;
- VA account remains `va_clinic` and separate from doctor-office accounts;
- platform-admin does not bypass account membership without a separate approved design;
- viewer, operator, admin, and owner role behavior is account-local;
- account-scoped case queries cannot fall back to unscoped case lists;
- disabled route behavior remains 404-before-auth where applicable;
- no PHI, payload, raw-row, token, JWT, or credentialed values appear in logs or responses.

## Explicit Non-Goals

This slice does not add:

- auth integration changes;
- account-scoped authorization runtime code;
- account-scoped case filtering;
- backend account-scoped requests;
- routes;
- route registration;
- UI;
- account switching;
- App-level active-account runtime state;
- localStorage, sessionStorage, URL, query, route-state, or browser-history account state;
- persistence;
- config parsing;
- feature flags;
- production preflight changes;
- PHI gate changes;
- writes, creates, updates, deletes, or seeds;
- SQL migrations;
- platform-admin surfaces;
- public/no-login links;
- lab exchange;
- case packet access;
- lab directory access;
- uploads/storage;
- AI/model calls;
- production flag enablement;
- PHI behavior.

## Owner-Review Language

Future runtime implementation requires separate exact owner approval that names the route/resource/role/flag/schema/PHI constraints:

```text
Approved: implement CaseProof account-scoped authorization runtime enforcement for the exact routes, resources, roles, disabled flags, schema prerequisites, and PHI posture documented in the implementation plan.
```

Approval for this design plan does not approve runtime authorization, case filtering, UI, routes, writes, production flags, or PHI behavior.
