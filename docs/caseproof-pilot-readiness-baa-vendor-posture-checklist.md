# CaseProof Pilot Readiness BAA/Vendor Posture Checklist

Generated: 2026-06-29

Status: Docs/static planning guard only. This checklist does not approve PHI entry, start a pilot, enable a feature flag, create a route, create UI, write data, send cases, exchange with labs, issue public links, upload/store attachments, call AI, or change production configuration.

## Purpose

This checklist defines the BAA/HIPAA/vendor posture evidence that must be complete before any future CaseProof limited pilot owner GO. It complements:

- `docs/caseproof-limited-pilot-gate.md`;
- `docs/caseproof-limited-pilot-owner-review.md`;
- `docs/web-sync/phi-pilot-go-no-go.md`;
- `docs/web-sync/phi-production-runbook.md`;
- `deploy/render/web-sync-phi-production.yaml`;
- `scripts/web-sync-phi-production-gate.mjs`.

The checklist is not a runtime source of truth. Future production readiness must still be proved by the PHI production gate and owner-signed go/no-go package.

## Vendor Categories

Before PHI pilot approval, the owner-reviewed evidence package must explicitly cover each category that can store, process, route, secure, or observe pilot PHI:

- hosting and managed database provider for backend, web, database, backups, and restore evidence;
- Microsoft Entra / Microsoft 365 identity provider for authentication, roles, MFA, and account assignments;
- logs, monitoring, alerting, diagnostics, and support-access tooling;
- backup, restore, snapshot, retention, and disaster-recovery tooling;
- any future email, delivery, public-link, lab-exchange, attachment, file-storage, OCR, AI, or subprocess vendor before that surface is enabled.

Future AI, attachment, public-link, delivery, or lab-exchange vendors remain unavailable until a separate tracked slice records the vendor posture, runtime gate, and owner approval for that exact surface.

## Required Evidence Fields

Each required vendor/category entry must name:

- vendor or service category;
- covered service boundary;
- BAA/HIPAA posture status;
- owner who reviewed the posture;
- allowed data classes;
- explicitly disallowed data classes;
- encryption at rest and in transit posture;
- access-control and MFA posture;
- admin/support access boundary;
- subprocessor or connected-service review status;
- log retention and log access boundary;
- backup/restore retention boundary;
- breach notification and incident-support posture;
- evidence location or owner-held artifact label;
- review date;
- renewal or re-review date;
- unresolved risk summary;
- final readiness status.

Evidence labels must be metadata-only. Do not commit contracts, screenshots, account identifiers, tenant IDs, tokens, credentialed URLs, database URLs, patient identifiers, case notes, OCR text, images, raw logs, or PHI into this repository.

## Required Pilot Readiness Controls

Pilot readiness is blocked until all of these are true:

- BAA/vendor posture is confirmed for hosting, managed database, identity, logs, monitoring, backups, restore tooling, and any connected processor in the pilot path;
- the PHI production runbook points only to separate clean PHI production resources;
- the PHI production resource gate can be run with an untracked owner-approved env file;
- the pilot scope names one office account, one lab account or unmanaged route, one approved route type, and a one-case cap;
- role roster, MFA policy, staff onboarding/offboarding owner, backup owner, log review owner, rollback owner, support owner, and evidence owner are named;
- fresh backup/snapshot evidence and restore-path evidence are reviewed;
- final preflight, smoke, role check, log review, and PHI resource-gate evidence are reviewed;
- owner GO is explicitly recorded in the go/no-go package after the evidence review.

Standing implementation approval is not PHI owner GO. A green local test, a green CI run, or this checklist alone cannot approve PHI entry.

## Fail-Closed Conditions

Pilot readiness remains blocked if any of these are true:

- BAA/vendor posture is unknown, expired, missing, oral-only, ambiguous, or outside the pilot service boundary;
- a vendor or subprocessor can receive PHI but is not in the owner-reviewed evidence package;
- logs, backups, monitoring, support access, or incident response lack an assigned owner;
- the backup/restore path is undocumented or untested;
- the pilot scope is broader than the one-account, one-lab-or-route, one-case cap;
- role roster, MFA, onboarding, offboarding, or emergency access is unresolved;
- PHI could enter a synthetic, rehearsal, staging, development, or mixed database;
- a future AI, attachment, delivery, public-link, or lab-exchange vendor is implied by general approval instead of a separate tracked slice;
- any evidence requires committing secrets, PHI, raw logs, screenshots, contracts, credentialed URLs, or real identifiers.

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
- paid/destructive/vendor actions.

## Next Gate

After this checklist, the next safe pilot-readiness slice should stay docs/static and can plan backup/restore ownership, log-review ownership, or role/MFA matrix evidence. It must not enable production flags, PHI entry, pilot start, writes, sends, uploads, AI, lab exchange, public links, or operational routing.
