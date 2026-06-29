# CaseProof Pilot Readiness Pre-Entry Dry-Run Rehearsal Evidence Checklist

Generated: 2026-06-29

Status: Docs/static planning guard only. This checklist does not run a rehearsal, approve PHI entry, start a pilot, enable a feature flag, create a route, create UI, change auth, change role/MFA enforcement, provision users, write data, create cases, send cases, exchange with labs, issue public links, upload/store attachments, download or preview attachments, call AI, create alerts, send notifications, schedule follow-ups, assign work, trigger escalation action, create support tickets, create incident records, run backup jobs, run restore jobs, export logs, export production lists, or change production configuration.

## Purpose

This checklist defines the metadata-only evidence required to prove a future owner-observed CaseProof pre-entry dry-run rehearsal is planned, bounded, replayable, and blocked from PHI entry until separately approved. The pre-entry dry-run rehearsal evidence stays metadata-only. It complements:

- `docs/caseproof-pilot-readiness-baa-vendor-posture-checklist.md`;
- `docs/caseproof-pilot-readiness-backup-restore-log-review-checklist.md`;
- `docs/caseproof-pilot-readiness-role-mfa-matrix-evidence-checklist.md`;
- `docs/caseproof-pilot-readiness-support-on-call-ownership-evidence-checklist.md`;
- `docs/caseproof-pilot-readiness-limited-pilot-one-case-scope-evidence-checklist.md`;
- `docs/caseproof-pilot-readiness-owner-go-no-go-packet-evidence-checklist.md`;
- `docs/caseproof-pilot-readiness-final-pre-entry-packet-handoff-evidence-checklist.md`;
- `docs/caseproof-limited-pilot-gate.md`;
- `docs/caseproof-limited-pilot-owner-review.md`;
- `docs/web-sync/phi-pilot-go-no-go.md`;
- `docs/web-sync/phi-production-runbook.md`;
- `docs/web-sync/security-and-compliance-checklist.md`;
- `docs/web-sync/risk-register.md`;
- `scripts/web-sync-phi-production-gate.mjs`.

The checklist is not a runtime rehearsal runner. It records only expected evidence labels for a future owner-held rehearsal packet. The rehearsal packet itself, real case details, patient identifiers, screenshots, raw logs, raw request/response payloads, production env files, credentialed URLs, database URLs, tokens, signatures, exports, backups, and PHI must stay out of this repository.

Pre-entry dry-run rehearsal means the owner can review a no-write, metadata-only walk-through of the exact pilot entry sequence before any future PHI entry. It does not create a synthetic or real case, generate an export, send data, run backup/restore/log jobs, open a production window, start a pilot, or approve owner GO.

## Required Pre-Entry Dry-Run Fields

Each future pre-entry dry-run rehearsal record must name:

- pre-entry dry-run rehearsal label;
- rehearsal coordinator;
- rehearsal packet owner;
- owner observer role;
- clinical observer role;
- technical observer role;
- security/compliance observer role;
- support/on-call observer role;
- rehearsal date and time window;
- rehearsal environment label;
- exact feature commit and CI evidence label;
- exact PHI production gate pass label;
- owner go/no-go packet artifact label;
- final pre-entry packet handoff artifact label;
- one-case scope artifact label;
- planned first-case slot label;
- planned route-type label;
- planned lab or route-target label;
- BAA/vendor posture artifact label;
- backup/restore and log-review artifact label;
- role/MFA readiness artifact label;
- support/on-call artifact label;
- final smoke evidence label;
- fresh backup or snapshot label;
- rehearsal checklist artifact label;
- rehearsal result label;
- rehearsal stop condition;
- stop-entry rehearsal label;
- rollback rehearsal label;
- resume rehearsal label;
- no-write/no-send attestation label;
- no-PHI-in-repo attestation label;
- approved dry-run status label: `DRY_RUN_READY`, `BLOCKED`, or `DEFERRED`;
- pre-entry dry-run readiness status.

Evidence labels must be metadata-only. Do not commit patient names, patient identifiers, dentist names, case notes, OCR text, images, attachments, raw request/response payloads, prompts, model responses, support rosters, staff contact details, screenshots, raw logs, production env files, tokens, JWTs, credentialed URLs, database URLs, signatures, exports, backups, or PHI into this repository.

## Required Pre-Entry Dry-Run Matrix Rows

The owner-held pre-entry dry-run rehearsal matrix must include one metadata-only row for each required rehearsal domain:

- rehearsal step label;
- source checklist;
- observer role;
- expected evidence label;
- expected result label;
- required freshness window;
- `PASS`, `BLOCKED`, or `DEFERRED` status;
- blocker label;
- dependency labels;
- stop-entry decision label;
- rollback decision label;
- resume decision label;
- no-write/no-send proof label;
- owner-held storage label;
- rehearsal disposition.

The committed repository may record only rehearsal-domain labels, source checklist paths, owner-role labels, PASS/BLOCKED/DEFERRED summaries, dates, counts, freshness windows, owner-held storage labels, and packet-index labels. The committed repository must not contain the owner-held dry-run packet, real case details, patient details, lab contact details, staff roster, screenshots, raw logs, raw payloads, signatures, production gate env files, credentialed links, exports, backups, or PHI.

## Required Rehearsal Controls

Pre-entry dry-run rehearsal readiness is blocked until all of these are true:

- every prior CaseProof pilot-readiness checklist is complete and owner-reviewed;
- the owner go/no-go packet exists as an owner-held metadata-only artifact label;
- the final pre-entry packet handoff exists as an owner-held metadata-only artifact label;
- the rehearsal packet is recorded outside this repository as a metadata-only artifact label;
- the rehearsal matrix includes all planned entry steps and no raw evidence payloads;
- the latest local verification label and hosted CI evidence label match the exact feature commit labels under review;
- the PHI production resource gate pass label is tied to the exact owner-reviewed environment labels;
- exactly one doctor-office account, one lab or route target, one route-type label, and one case slot remain approved;
- no production list, export, send path, backup job, restore job, log export, notification, alert, follow-up, escalation, work assignment, resolution, closure, archive, or remake/rework event is run by the rehearsal;
- the no-write/no-send attestation covers routes, stores, API clients, UI controls, jobs, scripts, migrations, exports, backups, logs, and handoff notes;
- owner-held artifact locations are named as labels only and kept outside git;
- dev, staging, synthetic, rehearsal, prod-rehearsal, and PHI production labels are not mixed;
- stop-entry, rollback, and resume rehearsal labels are reviewed before any owner GO decision;
- any future PHI entry still requires a current owner-held GO decision and a current PHI production gate `PASS`.

Standing implementation approval is not PHI owner GO. Standing implementation approval is not pre-entry dry-run approval. A green local test, a green CI run, this checklist, or a dry-run rehearsal template alone cannot approve PHI entry.

## Fail-Closed Conditions

Pre-entry dry-run rehearsal readiness remains blocked if any of these are true:

- rehearsal coordinator, owner observer role, clinical observer role, technical observer role, security/compliance observer role, support/on-call observer role, or stop-entry owner is missing;
- any required rehearsal artifact is missing, stale, oral-only, ambiguous, unreviewed, broader than the approved pilot scope, or stored with real identifiers in the repository;
- the owner decision artifact is missing, stale, conflicting, not one of `GO`, `NO-GO`, or `DEFER`, or treated as reusable approval for unrelated work;
- the final pre-entry packet handoff artifact conflicts with the owner go/no-go packet, one-case scope, PHI production resource gate, backup/snapshot, role/MFA, support/on-call, BAA/vendor, stop-entry, rollback, or resume evidence;
- the latest local or hosted CI evidence label is missing, stale, failed, tied to a different feature commit, or treated as PHI owner GO;
- more than one case, account, lab, route target, route-type label, case-intake method, active pilot window, owner decision, dry-run packet, or rehearsal owner is approved;
- the PHI production resource gate has not passed for the exact owner-reviewed environment labels;
- the target environment labels reference dev, staging, test, synthetic, rehearsal, prod-rehearsal, or any non-PHI production resource as the real PHI entry target;
- owner-held artifact storage is unclear, public, credentialed through a committed link, or only available as an oral statement;
- the rehearsal would require committing patient identifiers, real case details, staff rosters, screenshots, raw logs, raw payloads, production env files, tokens, credentialed URLs, database URLs, signatures, exports, backups, or PHI;
- a future AI, attachment, delivery, public-link, live lookup, lab onboarding, lab exchange, lab acceptance, status-event write, production list, or operational routing action is implied by the rehearsal;
- support cannot stop entry, rollback, resume, or identify the on-call owner within the approved window;
- VA/commercial mixing is possible from the proposed account, lab, route, case, support, operator, packet, rehearsal, or owner-held evidence scope;
- client-supplied `accountId`, `labId`, route, packet, or shortcut fields could override server-held scope;
- pre-entry dry-run rehearsal depends on a runtime route, UI control, write path, export, send path, upload/storage path, AI/model call, notification, escalation action, work assignment, backup job, restore job, log export, or production flag change that is not separately implemented and owner-reviewed.

## Non-Approval Boundary

This checklist does not approve:

- production flag enablement;
- PHI entry;
- pilot start;
- final owner GO;
- auth integration changes;
- role/MFA enforcement changes;
- user provisioning;
- Entra app assignment changes;
- emergency access activation;
- public/no-login links;
- live lab lookup;
- lab onboarding;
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

After this checklist, the rehearsal findings triage evidence checklist is now complete as a docs/static planning guard in `docs/caseproof-pilot-readiness-rehearsal-findings-triage-evidence-checklist.md`. After this checklist, the next safe pilot-readiness slice should stay docs/static and can plan a rehearsal findings remediation scope evidence checklist. It must not enable production flags, PHI entry, pilot start, auth changes, user provisioning, writes, sends, exports, uploads, AI, lab exchange, public links, backup execution, restore execution, log export, notifications, escalation action, work assignment, resolution action, closure action, archive action, finding closure, finding archive, operational routing, live lookup, lab onboarding, lab acceptance, or any runtime behavior.
