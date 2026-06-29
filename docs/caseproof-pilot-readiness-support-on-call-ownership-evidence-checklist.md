# CaseProof Pilot Readiness Support/On-Call Ownership Checklist

Generated: 2026-06-29

Status: Docs/static planning guard only. This checklist does not approve PHI entry, start a pilot, enable a feature flag, create a route, create UI, create alerts, send notifications, schedule follow-ups, assign work, trigger escalation action, write data, send cases, exchange with labs, issue public links, upload/store attachments, call AI, or change production configuration.

## Purpose

This checklist defines the support, on-call, escalation, communication, pause, rollback, resume, and evidence ownership that must be complete before any future CaseProof limited pilot owner GO. It complements:

- `docs/caseproof-pilot-readiness-baa-vendor-posture-checklist.md`;
- `docs/caseproof-pilot-readiness-backup-restore-log-review-checklist.md`;
- `docs/caseproof-pilot-readiness-role-mfa-matrix-evidence-checklist.md`;
- `docs/caseproof-limited-pilot-gate.md`;
- `docs/caseproof-limited-pilot-owner-review.md`;
- `docs/web-sync/phi-pilot-go-no-go.md`;
- `docs/web-sync/phi-production-runbook.md`;
- `docs/web-sync/security-and-compliance-checklist.md`;
- `docs/web-sync/risk-register.md`;
- `scripts/web-sync-phi-production-gate.mjs`.

The checklist is not a runtime source of truth. Future production readiness must still be proved by the PHI production gate, owner-reviewed support evidence, and an owner-signed go/no-go package.

## Required Support/On-Call Evidence Fields

Each future CaseProof pilot evidence package must name:

- pilot support owner;
- primary on-call owner;
- backup on-call owner;
- escalation owner;
- incident commander or incident-response owner;
- rollback owner;
- resume authority owner;
- clinical owner;
- technical owner;
- access and log-review owner;
- communications owner;
- evidence owner;
- stop-entry authority;
- rollback authority;
- approved support coverage window;
- approved time zone;
- after-hours boundary;
- expected first-response window;
- expected escalation window;
- contact channel label, without committing phone numbers, emails, chat URLs, or credentialed links;
- escalation path label;
- emergency access and revocation path label;
- support runbook location label;
- decision log location label;
- incident severity labels;
- kill-criteria mapping to `docs/caseproof-limited-pilot-gate.md`;
- owner-held evidence artifact label;
- last support/on-call review date;
- next support/on-call review date;
- final support/on-call readiness status.

Evidence labels must be metadata-only. Do not commit staff names, personal emails, phone numbers, chat links, calendar invites, screenshots, tokens, JWTs, credentialed URLs, database URLs, patient identifiers, case notes, OCR text, images, raw logs, support transcripts, or PHI into this repository.

## Required Pilot Support Matrix Rows

The owner-held support matrix must include one metadata-only row for each approved pilot support scenario:

- scenario label;
- severity label;
- detection source label, such as owner report, smoke result, health check, audit review, or log review;
- first responder role;
- escalation owner;
- stop condition;
- stop-entry owner;
- rollback path label;
- resume authority;
- communication boundary;
- approved communication audience label;
- evidence to collect, limited to metadata-only proof;
- response window;
- after-hours handling label;
- fallback workflow label;
- final readiness result.

The committed repository may record only scenario labels, owner-role labels, PASS/FAIL summaries, counts, dates, support windows, and owner-held artifact labels. The committed repository must not contain the support roster itself.

## Required Pilot Readiness Controls

Pilot readiness is blocked until all of these are true:

- support, on-call, escalation, rollback, resume, communications, and evidence owners are assigned and reachable for the approved pilot window;
- support coverage matches the approved pilot window and route scope;
- the support matrix covers owner pause, auth or role failure, cross-account access, PHI log or payload leak, backup or restore gap, unexpected write/send/exchange, lab scope mismatch, and AI or attachment runtime enabled unexpectedly;
- the stop-entry authority can pause pilot entry without waiting for a code change;
- rollback authority can invoke the owner-approved rollback procedure;
- resume authority is separate from first responder convenience and requires owner-reviewed evidence;
- emergency access and revocation are mapped to the role/MFA checklist;
- backup/restore and log-review escalation are mapped to the backup/log checklist;
- vendor or subprocessor questions are mapped to the BAA/vendor checklist;
- role/MFA failures are mapped to the role/MFA checklist;
- communications are limited to owner-approved support channels and metadata-only summaries;
- logs, support notes, incident notes, and evidence summaries avoid raw PHI, raw payloads, tokens, screenshots, credentialed links, and patient identifiers;
- final support/on-call evidence is reviewed together with BAA/vendor, backup/restore, log-review, role/MFA, smoke, and PHI resource-gate evidence before owner GO.

Standing implementation approval is not PHI owner GO. A green local test, a green CI run, a named support owner, a support window, or this checklist alone cannot approve PHI entry.

## Fail-Closed Conditions

Pilot readiness remains blocked if any of these are true:

- pilot support owner, primary on-call owner, backup on-call owner, escalation owner, incident-response owner, rollback owner, resume authority, communications owner, access/log-review owner, or evidence owner is missing;
- support coverage is missing, stale, oral-only, ambiguous, not reachable, broader than the approved pilot scope, or stored as a roster in the repository;
- the owner cannot identify who pauses pilot entry, investigates, communicates, rolls back, collects evidence, and approves resume;
- stop-entry authority, rollback authority, or resume authority is missing or conflicts with the approved owner GO package;
- after-hours handling is unresolved for the approved pilot window;
- escalation depends on runtime alerts, notifications, scheduling, work assignment, or dispatch behavior that is not implemented and owner-reviewed;
- contact details, calendar invites, chat links, staff names, customer names, screenshots, raw logs, support transcripts, tokens, credentialed URLs, real identifiers, or PHI would need to be committed;
- support evidence is not tied to the BAA/vendor, backup/log, role/MFA, PHI production gate, and limited-pilot kill criteria;
- communications would include raw PHI, patient identifiers, case notes, OCR text, attachments, prompts, model responses, or raw request/response payloads;
- a support, platform, admin, or break-glass path could bypass owner GO, account isolation, role/MFA, backup/log review, or production gates.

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
- runtime alert creation;
- notification sends;
- follow-up scheduling;
- escalation action;
- work assignment;
- support ticket creation;
- incident record creation;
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

After this checklist, the limited-pilot one-case scope evidence checkpoint is now complete as a docs/static planning guard. Further safe pilot-readiness slices should stay docs/static and can plan a pilot owner go/no-go packet evidence checklist. They must not enable production flags, PHI entry, pilot start, auth changes, user provisioning, writes, sends, uploads, AI, lab exchange, public links, backup execution, restore execution, log export, notifications, escalation action, work assignment, or operational routing.
