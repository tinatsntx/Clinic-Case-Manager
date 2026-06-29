# CaseProof Pilot Readiness Backup/Restore And Log-Review Ownership Checklist

Generated: 2026-06-29

Status: Docs/static planning guard only. This checklist does not approve PHI entry, start a pilot, enable a feature flag, create a route, create UI, write data, send cases, exchange with labs, issue public links, upload/store attachments, call AI, or change production configuration.

## Purpose

This checklist defines the backup/restore ownership and log-review evidence that must be complete before any future CaseProof limited pilot owner GO. It complements:

- `docs/caseproof-pilot-readiness-baa-vendor-posture-checklist.md`;
- `docs/caseproof-limited-pilot-gate.md`;
- `docs/caseproof-limited-pilot-owner-review.md`;
- `docs/web-sync/phi-pilot-go-no-go.md`;
- `docs/web-sync/phi-production-runbook.md`;
- `docs/web-sync/database-backup-restore-drill.md`;
- `docs/web-sync/security-and-compliance-checklist.md`;
- `scripts/web-sync-db-restore-drill.mjs`;
- `scripts/web-sync-phi-production-gate.mjs`.

The checklist is not a runtime source of truth. Future production readiness must still be proved by the PHI production gate and owner-signed go/no-go package.

## Required Backup And Restore Evidence Fields

Each future CaseProof pilot evidence package must name:

- backup owner;
- restore owner;
- verification owner;
- rollback owner;
- evidence owner;
- source environment label;
- source database label;
- isolated restore target label;
- backup provider or tool;
- backup or snapshot artifact label;
- backup timestamp;
- backup retention boundary;
- point-in-time recovery posture;
- target RPO;
- actual backup frequency;
- target RTO;
- actual restore drill duration;
- restore operator;
- verification operator;
- related deploy commit;
- restored `cdl_cases` count;
- restored `lab_work_logs` count;
- restored `caseproof_accounts` count;
- restored `caseproof_account_memberships` count;
- restored `caseproof_lab_directory_entries` count;
- restored `caseproof_external_exchange_drafts` count;
- restored `audit_events` count;
- clean database or owner-approved seed-state result;
- restore-path limitation summary;
- unresolved risk summary;
- final backup/restore readiness status.

Evidence labels must be metadata-only. Do not commit backup files, dumps, screenshots, provider console captures, database URLs, tokens, credentialed URLs, patient identifiers, case notes, OCR text, images, raw logs, or PHI into this repository.

## Required Log-Review Evidence Fields

Each future CaseProof pilot evidence package must name:

- log review owner;
- log access owner;
- retention owner;
- escalation owner;
- incident-support owner;
- reviewed service or log source labels;
- review time window;
- reviewer;
- query or sampling method label;
- reviewed entry count or bounded query window;
- token, authorization header, JWT, private-key, database URL, and credentialed URL checks;
- patient identifier, case note, OCR text, attachment, report, prompt, response, and raw payload checks;
- PHI-shaped pattern checks;
- diagnostic logging posture;
- retention period;
- access restriction posture;
- redaction posture;
- finding summary;
- remediation owner for any finding;
- re-review date;
- final log-review readiness status.

The review record must use safe counts, service labels, timestamps, and PASS/FAIL results only. Do not copy raw log lines, request bodies, response bodies, screenshots, tokens, patient identifiers, notes, OCR text, image/file names, prompts, model responses, or PHI into this repository.

## Required Pilot Readiness Controls

Pilot readiness is blocked until all of these are true:

- backup and restore owners are assigned and reachable for the approved pilot window;
- log review, retention, access, escalation, and incident-support owners are assigned;
- a fresh backup or provider snapshot exists immediately before pilot start;
- restore proof is performed against an isolated restore target, not the source database;
- restored table counts match the source evidence for CDL, lab work, CaseProof account, membership, lab-directory, external-exchange draft, and audit-event tables;
- restore verification confirms clean database start or owner-approved seed state before PHI entry;
- RPO and RTO are written down and owner-reviewed;
- log review covers backend, web/static hosting, database/job output, auth, and any connected processor in the pilot path;
- log review checks for tokens, credentialed URLs, database URLs, raw payloads, OCR, notes, attachments, prompts, responses, reports, and patient identifiers;
- final preflight, smoke, backup/restore, log review, and PHI resource-gate evidence are reviewed together before owner GO.

Standing implementation approval is not PHI owner GO. A green local test, a green CI run, a backup artifact, or this checklist alone cannot approve PHI entry.

## Fail-Closed Conditions

Pilot readiness remains blocked if any of these are true:

- backup owner, restore owner, rollback owner, log review owner, log access owner, retention owner, escalation owner, or evidence owner is missing;
- the backup or snapshot is stale, missing, unverified, oral-only, or outside the pilot resource boundary;
- restore proof uses the source database, a mixed database, a synthetic rehearsal database, or an unlabeled target;
- restored counts are missing, mismatched, or cannot prove `audit_events` were preserved;
- RPO or RTO is missing, unrealistic, or not owner-reviewed;
- logs are unavailable, inaccessible to the approved reviewer, or outside the reviewed time window;
- logs contain tokens, authorization headers, JWT-looking values, private keys, database URLs, credentialed URLs, raw payloads, OCR text, notes, attachments, prompts, responses, reports, patient identifiers, or PHI-shaped content;
- diagnostic logging is enabled in a way that could expose PHI;
- any evidence requires committing backups, raw logs, screenshots, contracts, credentialed URLs, tokens, real identifiers, or PHI;
- the owner cannot identify who stops entry, restores data, reviews logs, and signs off before resuming after an incident.

## Non-Approval Boundary

This checklist does not approve:

- production flag enablement;
- PHI entry;
- pilot start;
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

After this checklist, the role/MFA, support/on-call ownership, and limited-pilot one-case scope evidence checkpoints are now complete as docs/static planning guards. Further safe pilot-readiness slices should stay docs/static and can plan a pilot owner go/no-go packet evidence checklist. They must not enable production flags, PHI entry, pilot start, writes, sends, uploads, AI, lab exchange, public links, backup execution, restore execution, log export, auth changes, user provisioning, or operational routing.
