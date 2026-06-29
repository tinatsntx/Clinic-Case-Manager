# CaseProof Pilot Readiness Role/MFA Matrix Checklist

Generated: 2026-06-29

Status: Docs/static planning guard only. This checklist does not approve PHI entry, start a pilot, enable a feature flag, create a route, create UI, change auth integration, enforce MFA, write data, send cases, exchange with labs, issue public links, upload/store attachments, call AI, or change production configuration.

## Purpose

This checklist defines the role roster, MFA policy, and access-evidence matrix that must be complete before any future CaseProof limited pilot owner GO. It complements:

- `docs/caseproof-pilot-readiness-baa-vendor-posture-checklist.md`;
- `docs/caseproof-pilot-readiness-backup-restore-log-review-checklist.md`;
- `docs/caseproof-limited-pilot-gate.md`;
- `docs/caseproof-limited-pilot-owner-review.md`;
- `docs/web-sync/phi-pilot-go-no-go.md`;
- `docs/web-sync/phi-production-runbook.md`;
- `docs/web-sync/production-oidc-provider-setup.md`;
- `docs/web-sync/security-and-compliance-checklist.md`;
- `docs/web-sync/synthetic-staging-deployment-checklist.md`;
- `sync-backend/src/types.ts`;
- `scripts/web-sync-phi-production-gate.mjs`.

The checklist is not a runtime source of truth. Future production readiness must still be proved by backend-verified OIDC claims, the PHI production gate, and an owner-signed go/no-go package.

## Required Role/MFA Evidence Fields

Each future CaseProof pilot evidence package must name:

- access roster owner;
- role mapping owner;
- MFA policy owner;
- onboarding owner;
- offboarding owner;
- emergency access owner;
- evidence owner;
- identity provider tenant/app label;
- backend OIDC issuer label;
- backend OIDC audience label;
- backend OIDC JWKS label;
- configured `OIDC_ROLE_CLAIM`;
- configured `OIDC_MFA_CLAIM`, or an explicit owner-reviewed reason why no MFA claim is used;
- configured `OIDC_REQUIRED_MFA_VALUE` when `OIDC_MFA_CLAIM` is set;
- exact role-claim mapping for `viewer`, `operator`, and `admin`;
- approved pilot user roster label;
- approved pilot account label;
- approved pilot lab or route label;
- approved pilot route type;
- least-privilege role matrix;
- MFA enrollment or conditional-access policy label;
- app assignment or allowed-user group label;
- onboarding checklist owner-held artifact label;
- offboarding and revocation checklist owner-held artifact label;
- emergency access procedure label;
- last access review date;
- next access review date;
- `/v1/me` role verification result for each approved role or documented narrower pilot role scope;
- role-limited smoke result for viewer read-only access;
- role-limited smoke result for operator pilot-case action scope if operator is approved;
- role-limited smoke result for admin pilot-support scope if admin is approved;
- audit metadata verification result;
- unresolved access risk summary;
- final role/MFA readiness status.

Evidence labels must be metadata-only. Do not commit staff names, personal emails, tenant IDs, raw claims, screenshots, tokens, JWTs, credentialed URLs, database URLs, patient identifiers, case notes, OCR text, images, raw logs, or PHI into this repository.

## Required Matrix Rows

The owner-held matrix must include one metadata-only row for each approved pilot actor or service-access path:

- roster row label;
- account label;
- auth mode, which must be `oidc` for PHI pilot access;
- actor label;
- assigned role, limited to `viewer`, `operator`, or `admin`;
- access reason;
- approved route or workflow boundary;
- MFA policy applied;
- role assignment source;
- assignment reviewer;
- onboarding status;
- offboarding and revocation path;
- allowed actions;
- explicitly disallowed actions;
- emergency or break-glass exception status;
- access start date;
- access end or re-review date;
- final readiness result.

The committed repository may record only matrix labels, role names, PASS/FAIL summaries, counts, dates, and owner-held artifact labels. The committed repository must not contain the roster itself.

## Required Pilot Readiness Controls

Pilot readiness is blocked until all of these are true:

- production PHI access uses backend-verified OIDC claims, not dev headers, shared token mode, synthetic IdP, browser-supplied role headers, or client-provided account fields;
- `DEV_AUTH_ENABLED=false` and `SYNTHETIC_OIDC_IDP_ENABLED=false` for the PHI pilot path;
- backend role mapping accepts only `viewer`, `operator`, and `admin`;
- missing, ambiguous, unsupported, or forged role claims fail closed;
- `OIDC_MFA_CLAIM` and `OIDC_REQUIRED_MFA_VALUE` are both configured when MFA claim enforcement is used, with exact-value matching;
- if MFA claim enforcement is not technically available, the owner-reviewed evidence package names the alternate Entra conditional-access or MFA policy proof before owner GO;
- the approved roster is scoped to exactly one pilot office account and the approved lab or route;
- VA/commercial account mixing is blocked;
- viewer access is read-only;
- operator access is limited to the approved pilot route and one-case cap;
- admin access is limited to pilot support and cannot bypass owner GO, role roster, MFA, backup, log-review, vendor, or PHI resource gates;
- platform/support/admin access is not a pilot-actor bypass and requires separate owner-reviewed evidence;
- onboarding, offboarding, and emergency revocation owners are reachable for the approved pilot window;
- audit metadata records actor, role, account, safe action label, timestamp, and source client without raw PHI values;
- final preflight, smoke, role/MFA matrix, backup/restore, log review, BAA/vendor posture, and PHI resource-gate evidence are reviewed together before owner GO.

Standing implementation approval is not PHI owner GO. A green local test, a green CI run, a role matrix, an MFA policy label, or this checklist alone cannot approve PHI entry.

## Fail-Closed Conditions

Pilot readiness remains blocked if any of these are true:

- access roster owner, role mapping owner, MFA policy owner, onboarding owner, offboarding owner, emergency access owner, or evidence owner is missing;
- the role roster is missing, stale, oral-only, ambiguous, broader than the approved pilot scope, or stored in the repository;
- a user, service account, break-glass account, platform admin, support account, or shared account can reach pilot PHI without owner-reviewed evidence;
- role claims are missing, unsupported, ambiguous, client-supplied, browser-header-derived, or mapped outside `viewer`, `operator`, and `admin`;
- MFA evidence is missing, oral-only, not active for the approved pilot actors, or not tied to the production PHI identity provider;
- `OIDC_MFA_CLAIM` is configured without an exact `OIDC_REQUIRED_MFA_VALUE`;
- dev auth, token mode, synthetic IdP, or shared bearer credentials would be used for PHI pilot access;
- viewer can write, operator can exceed the approved route/one-case cap, or admin can bypass owner GO and production gates;
- onboarding, offboarding, or emergency revocation cannot be completed during the pilot window;
- audit metadata cannot prove actor, role, account, safe action label, timestamp, and source client without exposing PHI;
- any evidence requires committing rosters, staff names, emails, screenshots, raw claims, raw logs, tokens, credentialed URLs, real identifiers, or PHI.

## Non-Approval Boundary

This checklist does not approve:

- production flag enablement;
- PHI entry;
- pilot start;
- auth integration changes;
- role/MFA enforcement changes;
- user provisioning;
- Entra app assignment changes;
- emergency access activation;
- public/no-login links;
- lab exchange;
- lab acceptance;
- status-event writes;
- write paths;
- automatic sends;
- uploads, downloads, previews, or attachment storage;
- AI/model calls;
- OCR, prompt, response, or AI-result storage;
- account switching runtime;
- account-scoped case filtering;
- operational routing decisions;
- paid/destructive/vendor actions;
- backup job creation;
- restore job execution;
- log export or retention job execution.

## Next Gate

After this checklist, the next safe pilot-readiness slice should stay docs/static.

The support/on-call ownership and limited-pilot one-case scope evidence checkpoints are now complete as docs/static planning guards, and further safe work can plan a pilot owner go/no-go packet evidence checklist. It must not enable production flags, PHI entry, pilot start, auth changes, user provisioning, writes, sends, uploads, AI, lab exchange, public links, backup execution, restore execution, log export, notifications, escalation action, work assignment, or operational routing.
