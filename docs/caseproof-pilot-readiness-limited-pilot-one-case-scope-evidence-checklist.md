# CaseProof Pilot Readiness Limited-Pilot One-Case Scope Checklist

Generated: 2026-06-29

Status: Docs/static planning guard only. This checklist does not approve PHI entry, start a pilot, enable a feature flag, create a route, create UI, change auth, change role/MFA enforcement, provision users, write data, send cases, exchange with labs, issue public links, upload/store attachments, call AI, create alerts, send notifications, schedule follow-ups, assign work, trigger escalation action, run backup jobs, run restore jobs, export logs, or change production configuration.

## Purpose

This checklist defines the metadata-only evidence required to prove that a future CaseProof limited pilot is scoped to exactly one owner-approved case before any later owner GO package. It complements:

- `docs/caseproof-pilot-readiness-baa-vendor-posture-checklist.md`;
- `docs/caseproof-pilot-readiness-backup-restore-log-review-checklist.md`;
- `docs/caseproof-pilot-readiness-role-mfa-matrix-evidence-checklist.md`;
- `docs/caseproof-pilot-readiness-support-on-call-ownership-evidence-checklist.md`;
- `docs/caseproof-pilot-readiness-owner-go-no-go-packet-evidence-checklist.md`;
- `docs/caseproof-limited-pilot-gate.md`;
- `docs/caseproof-limited-pilot-owner-review.md`;
- `docs/web-sync/phi-pilot-go-no-go.md`;
- `docs/web-sync/phi-production-runbook.md`;
- `docs/web-sync/security-and-compliance-checklist.md`;
- `docs/web-sync/risk-register.md`;
- `scripts/web-sync-phi-production-gate.mjs`.

The checklist is not a runtime source of truth. Future production readiness must still be proved by the PHI production gate, owner-reviewed one-case scope evidence, and an owner-signed go/no-go package.

## Required One-Case Scope Evidence Fields

Each future CaseProof pilot evidence package must name:

- pilot label;
- one-case scope owner;
- clinical owner;
- technical owner;
- pilot support owner;
- stop-entry authority;
- rollback owner;
- resume authority owner;
- evidence owner;
- approved doctor-office account label;
- approved lab or route label;
- approved route-type label from `docs/caseproof-limited-pilot-gate.md`;
- one-case cap;
- non-synthetic scope;
- owner GO recorded as metadata;
- approved case-intake method label;
- permitted PHI field boundary label;
- explicitly disallowed data class labels;
- approved start window;
- approved end window;
- pre-entry checklist artifact label;
- role/MFA readiness artifact label;
- backup/restore and log-review artifact label;
- support/on-call artifact label;
- BAA/vendor posture artifact label;
- PHI production resource gate pass label;
- final smoke evidence label;
- fresh backup or snapshot label;
- final pre-entry owner review date;
- final one-case readiness status.

Evidence labels must be metadata-only. Do not commit patient names, patient identifiers, dentist names, case notes, OCR text, images, attachments, raw request/response payloads, prompts, model responses, support rosters, staff contact details, screenshots, raw logs, tokens, JWTs, credentialed URLs, database URLs, or PHI into this repository.

## Required One-Case Matrix Row

The owner-held one-case scope matrix must include exactly one metadata-only case row:

- case slot label;
- doctor-office account label;
- lab or route label;
- route-type label;
- case-intake source label;
- allowed actor role labels;
- allowed action labels;
- disallowed action labels;
- allowed data-field labels;
- excluded data-field labels;
- required smoke check labels;
- required log-review labels;
- required backup or snapshot check labels;
- stop condition;
- rollback path label;
- resume authority;
- final readiness result.

The committed repository may record only labels, PASS/FAIL summaries, counts, dates, owner-role labels, route-type labels, and owner-held artifact labels. The committed repository must not contain the real case, the patient, the lab contact, the staff roster, screenshots, raw logs, or the one-case evidence packet itself.

## Required Scope Controls

Pilot readiness is blocked until all of these are true:

- exactly one doctor-office account is approved for the pilot;
- exactly one lab or route target is approved for the pilot;
- exactly one route-type label is approved for the pilot;
- exactly one case slot is approved for the pilot;
- the one-case cap is explicit and owner-reviewed;
- non-synthetic scope is explicit and owner-reviewed;
- owner GO recorded as metadata is required before any PHI entry;
- the approved route type is one of `read_only_web`, `manual_case_entry`, or `iphone_backup_import`;
- the approved case-intake method is written down before any PHI entry;
- the permitted PHI field boundary is written down without committing real PHI;
- disallowed fields and disallowed actions are written down before any PHI entry;
- support/on-call, rollback, resume, backup/log, role/MFA, BAA/vendor, smoke, and PHI production gate evidence are complete before owner GO;
- the owner can stop entry after zero or one case without waiting for a code change;
- rollback and resume are tied to owner-reviewed evidence, not staff convenience;
- any iPhone backup import path remains separately gated by the import runbook and owner-approved import window;
- any manual entry path starts with one limited pilot case only;
- final owner go/no-go reviews the one-case scope evidence together with all CaseProof pilot-readiness checklists.

Standing implementation approval is not PHI owner GO. A green local test, a green CI run, or this checklist alone cannot approve PHI entry. A green local test, a green CI run, one named account, one named lab, or one route-type label also cannot approve PHI entry.

## Fail-Closed Conditions

Pilot readiness remains blocked if any of these are true:

- one-case scope owner, clinical owner, technical owner, support owner, stop-entry authority, rollback owner, resume authority, or evidence owner is missing;
- account scope is missing, stale, oral-only, ambiguous, broader than one account, or stored with real identifiers in the repository;
- lab or route scope is missing, stale, oral-only, ambiguous, broader than one lab or route, pending, revoked, blocked, or stored with real contact details in the repository;
- pending/revoked/blocked labs are included in the proposed pilot scope;
- more than one case, account, lab, route target, route-type label, case-intake method, or active pilot window is approved;
- VA and commercial workflows could mix;
- VA/commercial mixing is possible from the proposed account, lab, route, or case scope;
- demo, synthetic, staging, rehearsal, test, or dev data could become production routeable;
- demo/synthetic production routing is possible from the proposed scope;
- client-supplied `accountId`, `labId`, route, or shortcut fields could override server-held scope;
- client-supplied accountId or labId shortcut fields would be needed to make the pilot work;
- a `seamless_exchange_candidate` label is treated as send, exchange, lab acceptance, or production approval;
- a future AI, attachment, delivery, public-link, or lab-exchange vendor is implied by general approval;
- approved actors, allowed actions, disallowed actions, allowed data fields, excluded data fields, smoke checks, log-review checks, backup/snapshot checks, stop condition, rollback path, or resume authority are missing;
- support/on-call, role/MFA, backup/restore, log-review, BAA/vendor, PHI production resource gate, fresh backup/snapshot, final smoke, or final owner GO evidence is incomplete;
- the one-case evidence would require committing patient identifiers, real case details, staff rosters, screenshots, raw logs, raw payloads, tokens, credentialed URLs, database URLs, or PHI;
- any support, admin, break-glass, import, route, or lab path could bypass owner GO, account isolation, role/MFA, backup/log review, production gates, or the one-case cap.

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
- case creation;
- automatic sends;
- missing-info draft sends;
- uploads, downloads, previews, or attachment storage;
- AI/model calls;
- OCR, prompt, response, or AI-result storage;
- runtime alert creation;
- notification sends;
- follow-up scheduling;
- escalation action;
- work assignment;
- support ticket creation;
- incident record creation;
- backup job creation;
- restore job execution;
- log export or retention job execution;
- account switching runtime;
- account-scoped case filtering;
- operational routing decisions;
- paid/destructive/vendor actions.

## Next Gate

After this checklist, the pilot owner go/no-go packet evidence checklist is now complete as a docs/static planning guard in `docs/caseproof-pilot-readiness-owner-go-no-go-packet-evidence-checklist.md`. Further safe pilot-readiness slices should stay docs/static and can plan a final pre-entry packet handoff evidence checklist. They must not enable production flags, PHI entry, pilot start, auth changes, user provisioning, writes, sends, uploads, AI, lab exchange, public links, backup execution, restore execution, log export, notifications, escalation action, work assignment, operational routing, or any runtime behavior.
