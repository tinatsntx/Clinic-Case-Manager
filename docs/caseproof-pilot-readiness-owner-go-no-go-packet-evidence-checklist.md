# CaseProof Pilot Readiness Owner Go/No-Go Packet Evidence Checklist

Generated: 2026-06-29

Status: Docs/static planning guard only. This checklist does not approve PHI entry, start a pilot, enable a feature flag, create a route, create UI, change auth, change role/MFA enforcement, provision users, write data, send cases, exchange with labs, issue public links, upload/store attachments, call AI, create alerts, send notifications, schedule follow-ups, assign work, trigger escalation action, create support tickets, create incident records, run backup jobs, run restore jobs, export logs, or change production configuration.

## Purpose

This checklist defines the metadata-only evidence required before an owner can make a future CaseProof limited-pilot `GO`, `NO-GO`, or `DEFER` decision. It complements:

- `docs/caseproof-pilot-readiness-baa-vendor-posture-checklist.md`;
- `docs/caseproof-pilot-readiness-backup-restore-log-review-checklist.md`;
- `docs/caseproof-pilot-readiness-role-mfa-matrix-evidence-checklist.md`;
- `docs/caseproof-pilot-readiness-support-on-call-ownership-evidence-checklist.md`;
- `docs/caseproof-pilot-readiness-limited-pilot-one-case-scope-evidence-checklist.md`;
- `docs/caseproof-pilot-readiness-final-pre-entry-packet-handoff-evidence-checklist.md`;
- `docs/caseproof-limited-pilot-gate.md`;
- `docs/caseproof-limited-pilot-owner-review.md`;
- `docs/web-sync/phi-pilot-go-no-go.md`;
- `docs/web-sync/phi-production-runbook.md`;
- `docs/web-sync/security-and-compliance-checklist.md`;
- `docs/web-sync/risk-register.md`;
- `scripts/web-sync-phi-production-gate.mjs`.

The checklist is not a runtime source of truth. Future production readiness must still be proved by the PHI production gate, owner-reviewed go/no-go packet evidence, and owner-held decision records outside this repository.

## Required Owner Go/No-Go Packet Fields

Each future CaseProof pilot owner packet must name:

- packet label;
- owner decision authority;
- clinical owner;
- technical owner;
- pilot support owner;
- stop-entry authority;
- rollback owner;
- resume authority owner;
- evidence owner;
- decision recorder;
- approved decision labels: `GO`, `NO-GO`, or `DEFER`;
- final owner review date;
- decision window;
- approved doctor-office account label;
- approved lab or route label;
- approved route-type label from `docs/caseproof-limited-pilot-gate.md`;
- one-case scope artifact label;
- one-case cap;
- non-synthetic scope;
- BAA/vendor posture artifact label;
- backup/restore and log-review artifact label;
- role/MFA readiness artifact label;
- support/on-call artifact label;
- PHI production resource gate pass label;
- final smoke evidence label;
- fresh backup or snapshot label;
- kill-criteria review label;
- rollback path label;
- resume criteria label;
- no-go or defer reason label;
- post-decision evidence label;
- final owner go/no-go packet status.

Evidence labels must be metadata-only. Do not commit patient names, patient identifiers, dentist names, case notes, OCR text, images, attachments, raw request/response payloads, prompts, model responses, support rosters, staff contact details, screenshots, raw logs, tokens, JWTs, credentialed URLs, database URLs, or PHI into this repository.

## Required Owner Go/No-Go Matrix Rows

The owner-held go/no-go packet matrix must include one metadata-only row for each required evidence domain:

- evidence domain label;
- required owner role;
- owner reviewer;
- owner-held artifact label;
- required freshness window;
- review date;
- `PASS`, `BLOCKED`, or `DEFERRED` status;
- blocker label;
- decision impact;
- allowed next action label;
- disallowed next action label;
- rollback or stop-entry dependency;
- final disposition.

The committed repository may record only evidence domain labels, owner-role labels, PASS/BLOCKED/DEFERRED summaries, dates, counts, freshness windows, and owner-held artifact labels. The committed repository must not contain the real case, patient details, lab contact details, staff roster, screenshots, raw logs, raw payloads, the owner signature, or the owner-held go/no-go packet itself.

## Required Packet Controls

Pilot readiness is blocked until all of these are true:

- every prior CaseProof pilot-readiness checklist is complete and owner-reviewed;
- exactly one doctor-office account is approved for the pilot;
- exactly one lab or route target is approved for the pilot;
- exactly one route-type label is approved for the pilot;
- exactly one case slot is approved for the pilot;
- the one-case cap is explicit and owner-reviewed;
- non-synthetic scope is explicit and owner-reviewed;
- the approved route type is one of `read_only_web`, `manual_case_entry`, or `iphone_backup_import`;
- BAA/vendor, backup/restore, log-review, role/MFA, support/on-call, one-case scope, final smoke, fresh backup/snapshot, and PHI production resource gate evidence are complete;
- the PHI production resource gate pass is tied to the exact owner-reviewed environment labels;
- the owner decision is one of `GO`, `NO-GO`, or `DEFER`;
- the owner decision is recorded outside this repository as a metadata-only artifact label;
- the owner can stop entry after zero or one case without waiting for a code change;
- rollback and resume criteria are tied to owner-reviewed evidence, not staff convenience;
- any iPhone backup import path remains separately gated by the import runbook and owner-approved import window;
- any manual entry path starts with one limited pilot case only;
- final owner go/no-go reviews the one-case scope evidence together with all CaseProof pilot-readiness checklists.

Standing implementation approval is not PHI owner GO. A green local test, a green CI run, this checklist, or an owner go/no-go packet template alone cannot approve PHI entry.

## Fail-Closed Conditions

Pilot readiness remains blocked if any of these are true:

- owner decision authority, clinical owner, technical owner, support owner, stop-entry authority, rollback owner, resume authority, evidence owner, or decision recorder is missing;
- any required evidence domain is missing, stale, oral-only, ambiguous, unreviewed, broader than the approved pilot scope, or stored with real identifiers in the repository;
- account scope is missing, stale, oral-only, ambiguous, broader than one account, or stored with real identifiers in the repository;
- lab or route scope is missing, stale, oral-only, ambiguous, broader than one lab or route, pending, revoked, blocked, or stored with real contact details in the repository;
- more than one case, account, lab, route target, route-type label, case-intake method, active pilot window, or owner decision is approved;
- the `GO`, `NO-GO`, or `DEFER` decision label is missing or conflicts with evidence status;
- the PHI production resource gate has not passed for the exact owner-reviewed environment labels;
- the target environment labels reference dev, staging, test, synthetic, rehearsal, prod-rehearsal, or any non-PHI production resource;
- VA/commercial mixing is possible from the proposed account, lab, route, case, support, or operator scope;
- demo/synthetic production routing is possible from the proposed scope;
- client-supplied `accountId`, `labId`, route, or shortcut fields could override server-held scope;
- a `seamless_exchange_candidate` label is treated as send, exchange, lab acceptance, or production approval;
- a future AI, attachment, delivery, public-link, or lab-exchange vendor is implied by general approval;
- support/on-call, role/MFA, backup/restore, log-review, BAA/vendor, one-case scope, PHI production resource gate, fresh backup/snapshot, final smoke, rollback, stop-entry, or resume evidence is incomplete;
- the packet would require committing patient identifiers, real case details, staff rosters, screenshots, raw logs, raw payloads, tokens, credentialed URLs, database URLs, signatures, or PHI;
- final GO depends on standing implementation approval, a green local test, a green CI run, or this checklist alone;
- PHI owner GO would be reused to approve unrelated iPhone sync, lab row import, public/no-login links, AI review, attachment storage, live lab exchange, or broader production behavior;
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
- exports or production list generation;
- uploads, downloads, previews, or attachment storage;
- AI/model calls;
- OCR, prompt, response, or AI-result storage;
- runtime alert creation;
- notification sends;
- follow-up scheduling;
- escalation action;
- work assignment;
- resolution action;
- closure action;
- archive action;
- remake/rework event writes;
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

After this checklist, the final pre-entry packet handoff evidence checklist is now complete as a docs/static planning guard in `docs/caseproof-pilot-readiness-final-pre-entry-packet-handoff-evidence-checklist.md`. The next safe pilot-readiness slice should stay docs/static and can plan a pre-entry dry-run rehearsal evidence checklist. It must not enable production flags, PHI entry, pilot start, auth changes, user provisioning, writes, sends, exports, uploads, AI, lab exchange, public links, backup execution, restore execution, log export, notifications, escalation action, work assignment, resolution action, closure action, archive action, operational routing, or any runtime behavior.
