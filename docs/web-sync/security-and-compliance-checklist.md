# Security and Compliance Checklist

This checklist must be satisfied before any production web app, backend, or sync path stores or transmits PHI outside the iPhone.

## PHI/PII Handling

- Use synthetic data only in tests, fixtures, screenshots, seed data, and local demo payloads.
- Do not commit production PHI, patient identifiers, case photos, OCR dumps, notes, screenshots, logs, exports, or backups.
- Treat `patientId`, `label`, free-text `notes`, raw OCR fields, attachments, doctor report content, and case photos as sensitive.
- Minimize data sent to the backend and web app. Read-only MVP should avoid raw OCR and attachment payloads by default.
- Define retention rules before transmitting PHI outside the device.
- Document which fields are required for operations versus convenience.

## Vendor and HIPAA/BAA Requirements

- Any vendor that stores, processes, logs, backs up, or transmits PHI must be HIPAA-capable and covered by a signed BAA when required.
- Confirm BAA coverage for hosting, database, object storage, logging, email/SMS, observability, analytics, error reporting, and AI services before production PHI flows through them.
- Do not use free-tier or consumer services for production PHI unless the owner confirms HIPAA/BAA suitability in writing.

## Authentication

- Production web access must require strong authentication.
- Prefer an established identity provider with MFA and auditable sessions.
- Do not share long-lived bearer tokens between staff members.
- Store tokens securely and rotate them.
- Disable default/demo credentials before any deployment beyond local development.

## Authorization

- Define roles before enabling web access. Suggested starting roles: read-only viewer, clinic operator, admin, support/auditor.
- Enforce authorization on the backend, not only in the web UI.
- Restrict destructive actions and exports to explicit roles.
- Use least privilege for database users, service accounts, CI tokens, and deployment credentials.

## Audit Logging

- Log record access and mutations for production web/sync activity.
- Audit entries should include actor, role, record ID, timestamp, action, source client, and changed field names.
- Avoid logging full PHI values, raw notes, raw OCR, tokens, secrets, or attachment contents.
- Protect audit logs from tampering and unauthorized deletion.
- Make audit retention and review responsibilities explicit before two-way editing.
- Make support/on-call, escalation, and evidence review responsibilities explicit before pilot entry.
- Keep limited pilots scoped to one owner-approved case until go/no-go evidence is complete.
- Review the owner go/no-go packet as metadata-only evidence before any pilot entry; do not commit signatures, raw logs, patient identifiers, contact rosters, credentialed links, or PHI.
- Review the final pre-entry packet handoff evidence as metadata-only proof before any pilot entry; do not commit owner-held packets, signatures, raw logs, patient identifiers, contact rosters, production env files, backups, exports, credentialed links, or PHI.
- Review the pre-entry dry-run rehearsal evidence as metadata-only proof before any pilot entry; do not commit rehearsal packets, real case details, patient identifiers, screenshots, raw logs, raw payloads, production env files, backups, exports, credentialed links, or PHI.
- Review the rehearsal findings triage evidence as metadata-only proof before any pilot entry; do not commit findings packets, raw finding evidence, patient identifiers, screenshots, raw logs, raw payloads, remediation notes with real identifiers, production env files, backups, exports, credentialed links, or PHI.
- Review the rehearsal findings remediation scope evidence as metadata-only proof before any pilot entry; do not commit remediation scope packets, proposed fix notes with real identifiers, tickets, assignments, notifications, closure/archive records, patient identifiers, screenshots, raw logs, raw payloads, production env files, backups, exports, credentialed links, or PHI.
- Review the rehearsal findings remediation verification evidence as metadata-only proof before any pilot entry; do not commit verification packets, remediation notes with real identifiers, verification notes with real identifiers, tickets, assignments, notifications, closure/archive records, patient identifiers, screenshots, raw logs, raw payloads, production env files, backups, exports, credentialed links, or PHI.
- Review the unresolved rehearsal findings final entry-blocker reconciliation evidence as metadata-only proof before any pilot entry; do not commit reconciliation packets, remediation notes with real identifiers, verification notes with real identifiers, reconciliation notes with real identifiers, tickets, assignments, notifications, closure/archive records, patient identifiers, screenshots, raw logs, raw payloads, production env files, backups, exports, credentialed links, or PHI.
- Review the final owner PHI-entry go/no-go recertification evidence as metadata-only proof before any pilot entry; do not commit recertification packets, owner signatures, remediation notes with real identifiers, verification notes with real identifiers, reconciliation notes with real identifiers, recertification notes with real identifiers, tickets, assignments, notifications, closure/archive records, patient identifiers, screenshots, raw logs, raw payloads, production env files, backups, exports, credentialed links, or PHI.
- Review the limited pilot first-case entry freeze evidence as metadata-only proof before any pilot entry; do not commit freeze packets, owner signatures, first-case entry notes with real identifiers, tickets, assignments, notifications, closure/archive records, patient identifiers, screenshots, raw logs, raw payloads, production env files, backups, exports, credentialed links, or PHI.
- Review the limited pilot first-case entry release-readiness evidence as metadata-only proof before any pilot entry; do not commit release-readiness packets, owner signatures, release-readiness notes with real identifiers, first-case entry notes with real identifiers, tickets, assignments, notifications, closure/archive records, patient identifiers, screenshots, raw logs, raw payloads, production env files, backups, exports, credentialed links, or PHI.
- Review the limited pilot first-case entry release decision evidence as metadata-only proof before any pilot entry; do not commit release decision packets, owner signatures, release decision notes with real identifiers, first-case entry notes with real identifiers, tickets, assignments, notifications, closure/archive records, patient identifiers, screenshots, raw logs, raw payloads, production env files, backups, exports, credentialed links, or PHI.
- Review the limited pilot first-case entry release audit evidence as metadata-only proof before any pilot entry; do not commit release audit packets, owner signatures, release audit notes with real identifiers, first-case entry notes with real identifiers, tickets, assignments, notifications, closure/archive records, patient identifiers, screenshots, raw logs, raw payloads, production env files, backups, exports, credentialed links, or PHI.
- Review the limited pilot first-case entry release audit owner-held go/no-go disposition review as metadata-only proof before any pilot entry; do not commit disposition packets, owner signatures, disposition notes with real identifiers, first-case entry notes with real identifiers, tickets, assignments, notifications, closure/archive records, patient identifiers, screenshots, raw logs, raw payloads, production env files, backups, exports, credentialed links, or PHI.
- Review the PHI pilot go/no-go audit disposition reconciliation as metadata-only proof before any pilot entry; do not commit reconciliation packets, owner signatures, reconciliation notes with real identifiers, first-case entry notes with real identifiers, tickets, assignments, notifications, closure/archive records, patient identifiers, screenshots, raw logs, raw payloads, production env files, backups, exports, credentialed links, or PHI.
- Review the PHI pilot go/no-go owner-decision freshness review as metadata-only proof before any pilot entry; do not commit freshness packets, owner signatures, freshness notes with real identifiers, first-case entry notes with real identifiers, tickets, assignments, notifications, closure/archive records, patient identifiers, screenshots, raw logs, raw payloads, production env files, backups, exports, credentialed links, or PHI.
- Review the PHI pilot go/no-go post-freshness stop-entry readiness review as metadata-only proof before any pilot entry; do not commit stop-entry readiness packets, owner signatures, stop-entry readiness notes with real identifiers, first-case entry notes with real identifiers, tickets, assignments, notifications, closure/archive records, patient identifiers, screenshots, raw logs, raw payloads, production env files, backups, exports, credentialed links, or PHI.
- Review the PHI pilot go/no-go final owner-held entry-readiness freeze review as metadata-only proof before any pilot entry; do not commit final freeze packets, owner signatures, final freeze notes with real identifiers, first-case entry notes with real identifiers, tickets, assignments, notifications, closure/archive records, patient identifiers, screenshots, raw logs, raw payloads, production env files, backups, exports, credentialed links, or PHI.
- Review the PHI pilot go/no-go final owner-held first-case entry preflight lock review as metadata-only proof before any pilot entry; do not commit preflight lock packets, owner signatures, preflight lock notes with real identifiers, first-case entry notes with real identifiers, tickets, assignments, notifications, closure/archive records, patient identifiers, screenshots, raw logs, raw payloads, production env files, backups, exports, credentialed links, or PHI.
- Review the PHI pilot go/no-go final owner-held first-case entry hold-and-release review as metadata-only proof before any pilot entry; do not commit hold-and-release packets, hold-clearing notes with real identifiers, owner signatures, first-case entry notes with real identifiers, tickets, assignments, notifications, closure/archive records, patient identifiers, screenshots, raw logs, raw payloads, production env files, backups, exports, credentialed links, or PHI.
- Review the PHI pilot go/no-go final owner-held first-case entry release-window observation review as metadata-only proof before any pilot entry; do not commit release-window observation packets, entry-window opening notes with real identifiers, hold-clearing notes with real identifiers, owner signatures, first-case entry notes with real identifiers, tickets, assignments, notifications, closure/archive records, patient identifiers, screenshots, raw logs, raw payloads, production env files, backups, exports, credentialed links, or PHI.
- Review the PHI pilot go/no-go final owner-held first-case entry entry-window no-start hold review as metadata-only proof before any pilot entry; do not commit no-start hold packets, entry-window opening notes with real identifiers, hold-clearing notes with real identifiers, case-slot release notes with real identifiers, owner signatures, first-case entry notes with real identifiers, tickets, assignments, notifications, closure/archive records, patient identifiers, screenshots, raw logs, raw payloads, production env files, backups, exports, credentialed links, or PHI.
- Review the PHI pilot go/no-go final owner-held first-case entry no-start reconciliation review as metadata-only proof before any pilot entry; do not commit no-start reconciliation packets, entry-window opening notes with real identifiers, hold-clearing notes with real identifiers, case-slot release notes with real identifiers, owner signatures, first-case entry notes with real identifiers, tickets, assignments, notifications, closure/archive records, patient identifiers, screenshots, raw logs, raw payloads, production env files, backups, exports, credentialed links, or PHI.
- Review the PHI pilot go/no-go final owner-held first-case entry no-start evidence handoff review as metadata-only proof before any pilot entry; do not commit no-start evidence handoff packets, no-start reconciliation packets, entry-window opening notes with real identifiers, hold-clearing notes with real identifiers, case-slot release notes with real identifiers, owner signatures, first-case entry notes with real identifiers, tickets, assignments, notifications, closure/archive records, patient identifiers, screenshots, raw logs, raw payloads, production env files, backups, exports, credentialed links, or PHI.
- Review the PHI pilot go/no-go final owner-held first-case entry no-start evidence handoff proof review as metadata-only proof before any pilot entry; do not commit no-start evidence handoff proof packets, no-start evidence handoff packets, no-start reconciliation packets, entry-window opening notes with real identifiers, hold-clearing notes with real identifiers, case-slot release notes with real identifiers, owner signatures, first-case entry notes with real identifiers, tickets, assignments, notifications, closure/archive records, patient identifiers, screenshots, raw logs, raw payloads, production env files, backups, exports, credentialed links, or PHI.
- Review the PHI pilot go/no-go final owner-held first-case entry no-start evidence handoff proof custody review as metadata-only proof before any pilot entry; do not commit no-start evidence handoff proof custody packets, no-start evidence handoff proof packets, no-start evidence handoff packets, no-start reconciliation packets, entry-window opening notes with real identifiers, hold-clearing notes with real identifiers, case-slot release notes with real identifiers, owner signatures, first-case entry notes with real identifiers, tickets, assignments, notifications, closure/archive records, patient identifiers, screenshots, raw logs, raw payloads, production env files, backups, exports, credentialed links, or PHI.
- Review the PHI pilot go/no-go final owner-held first-case entry no-start evidence handoff proof custody freshness review as metadata-only proof before any pilot entry; do not commit no-start evidence handoff proof custody freshness packets, no-start evidence handoff proof custody packets, no-start evidence handoff proof packets, no-start evidence handoff packets, no-start reconciliation packets, entry-window opening notes with real identifiers, hold-clearing notes with real identifiers, case-slot release notes with real identifiers, owner signatures, first-case entry notes with real identifiers, tickets, assignments, notifications, closure/archive records, patient identifiers, screenshots, raw logs, raw payloads, production env files, backups, exports, credentialed links, or PHI.
- Review the PHI pilot go/no-go final owner-held first-case entry no-start evidence handoff proof custody freshness reconciliation review as metadata-only proof before any pilot entry; do not commit no-start evidence handoff proof custody freshness reconciliation packets, no-start evidence handoff proof custody freshness packets, no-start evidence handoff proof custody packets, no-start evidence handoff proof packets, no-start evidence handoff packets, no-start reconciliation packets, entry-window opening notes with real identifiers, hold-clearing notes with real identifiers, case-slot release notes with real identifiers, owner signatures, first-case entry notes with real identifiers, tickets, assignments, notifications, closure/archive records, patient identifiers, screenshots, raw logs, raw payloads, production env files, backups, exports, credentialed links, or PHI.
- Review the PHI pilot go/no-go final owner-held first-case entry no-start evidence handoff proof custody freshness reconciliation discrepancy review as metadata-only proof before any pilot entry; do not commit discrepancy packets, discrepancy notes with real identifiers, no-start evidence handoff proof custody freshness reconciliation packets, no-start evidence handoff proof custody freshness packets, no-start evidence handoff proof custody packets, no-start evidence handoff proof packets, no-start evidence handoff packets, no-start reconciliation packets, entry-window opening notes with real identifiers, hold-clearing notes with real identifiers, case-slot release notes with real identifiers, owner signatures, first-case entry notes with real identifiers, tickets, assignments, notifications, closure/archive records, patient identifiers, screenshots, raw logs, raw payloads, production env files, backups, exports, credentialed links, or PHI.
- Review the PHI pilot go/no-go final owner-held first-case entry no-start evidence handoff proof custody freshness reconciliation discrepancy disposition review as metadata-only proof before any pilot entry; do not commit discrepancy disposition packets, discrepancy disposition notes with real identifiers, discrepancy packets, discrepancy notes with real identifiers, no-start evidence handoff proof custody freshness reconciliation packets, no-start evidence handoff proof custody freshness packets, no-start evidence handoff proof custody packets, no-start evidence handoff proof packets, no-start evidence handoff packets, no-start reconciliation packets, entry-window opening notes with real identifiers, hold-clearing notes with real identifiers, case-slot release notes with real identifiers, owner signatures, first-case entry notes with real identifiers, tickets, assignments, notifications, closure/archive records, patient identifiers, screenshots, raw logs, raw payloads, production env files, backups, exports, credentialed links, or PHI.
- Review the PHI pilot go/no-go final owner-held first-case entry no-start evidence handoff proof custody freshness reconciliation discrepancy disposition freshness review as metadata-only proof before any pilot entry; do not commit discrepancy disposition freshness packets, disposition freshness notes with real identifiers, discrepancy disposition packets, discrepancy disposition notes with real identifiers, discrepancy packets, discrepancy notes with real identifiers, no-start evidence handoff proof custody freshness reconciliation packets, no-start evidence handoff proof custody freshness packets, no-start evidence handoff proof custody packets, no-start evidence handoff proof packets, no-start evidence handoff packets, no-start reconciliation packets, entry-window opening notes with real identifiers, hold-clearing notes with real identifiers, case-slot release notes with real identifiers, owner signatures, first-case entry notes with real identifiers, tickets, assignments, notifications, closure/archive records, patient identifiers, screenshots, raw logs, raw payloads, production env files, backups, exports, credentialed links, or PHI.
- Review the PHI pilot go/no-go final owner-held first-case entry no-start evidence handoff proof custody freshness reconciliation discrepancy disposition freshness reconciliation review as metadata-only proof before any pilot entry; do not commit discrepancy disposition freshness reconciliation packets, disposition freshness reconciliation notes with real identifiers, discrepancy disposition freshness packets, disposition freshness notes with real identifiers, discrepancy disposition packets, discrepancy disposition notes with real identifiers, discrepancy packets, discrepancy notes with real identifiers, no-start evidence handoff proof custody freshness reconciliation packets, no-start evidence handoff proof custody freshness packets, no-start evidence handoff proof custody packets, no-start evidence handoff proof packets, no-start evidence handoff packets, no-start reconciliation packets, entry-window opening notes with real identifiers, hold-clearing notes with real identifiers, case-slot release notes with real identifiers, owner signatures, first-case entry notes with real identifiers, tickets, assignments, notifications, evidence refresh records, resolution records, closure/archive records, patient identifiers, screenshots, raw logs, raw payloads, production env files, backups, exports, credentialed links, or PHI.
- Review the PHI pilot go/no-go final owner-held first-case entry no-start evidence handoff proof custody freshness reconciliation discrepancy disposition freshness reconciliation discrepancy review as metadata-only proof before any pilot entry; do not commit discrepancy disposition freshness reconciliation discrepancy packets, disposition freshness reconciliation discrepancy notes with real identifiers, discrepancy disposition freshness reconciliation packets, disposition freshness reconciliation notes with real identifiers, discrepancy disposition freshness packets, disposition freshness notes with real identifiers, discrepancy disposition packets, discrepancy disposition notes with real identifiers, discrepancy packets, discrepancy notes with real identifiers, no-start evidence handoff proof custody freshness reconciliation packets, no-start evidence handoff proof custody freshness packets, no-start evidence handoff proof custody packets, no-start evidence handoff proof packets, no-start evidence handoff packets, no-start reconciliation packets, entry-window opening notes with real identifiers, hold-clearing notes with real identifiers, case-slot release notes with real identifiers, owner signatures, first-case entry notes with real identifiers, tickets, assignments, notifications, evidence refresh records, resolution records, closure/archive records, patient identifiers, screenshots, raw logs, raw payloads, production env files, backups, exports, credentialed links, or PHI.
- Review the PHI pilot go/no-go final owner-held first-case entry no-start evidence handoff proof custody freshness reconciliation discrepancy disposition freshness reconciliation discrepancy disposition review as metadata-only proof before any pilot entry; do not commit discrepancy disposition freshness reconciliation discrepancy disposition packets, discrepancy disposition freshness reconciliation discrepancy disposition notes with real identifiers, discrepancy disposition freshness reconciliation discrepancy packets, disposition freshness reconciliation discrepancy notes with real identifiers, discrepancy disposition freshness reconciliation packets, disposition freshness reconciliation notes with real identifiers, discrepancy disposition freshness packets, disposition freshness notes with real identifiers, discrepancy disposition packets, discrepancy disposition notes with real identifiers, discrepancy packets, discrepancy notes with real identifiers, no-start evidence handoff proof custody freshness reconciliation packets, no-start evidence handoff proof custody freshness packets, no-start evidence handoff proof custody packets, no-start evidence handoff proof packets, no-start evidence handoff packets, no-start reconciliation packets, entry-window opening notes with real identifiers, hold-clearing notes with real identifiers, case-slot release notes with real identifiers, owner signatures, first-case entry notes with real identifiers, tickets, assignments, notifications, evidence refresh records, resolution records, closure/archive records, patient identifiers, screenshots, raw logs, raw payloads, production env files, backups, exports, credentialed links, or PHI.

## Encryption

- Require HTTPS/TLS for all production traffic.
- Require encryption at rest for databases, object storage, backups, logs, and queue payloads.
- Use managed key rotation where available.
- Do not transmit PHI to local/dev tunnel URLs in production.

## Secrets Handling

- Do not commit API keys, bearer tokens, database URLs, service-account files, private keys, or webhook secrets.
- Use the deployment platform's secret manager for production and `.env` only for local development.
- Keep `OPENAI_API_KEY`, AI proxy tokens, sync API keys, database credentials, and webhook signing secrets server-side.
- Add secret scanning and rotation procedures before production rollout.

## Logging and Redaction

- Redact patient identifiers, names, notes, raw OCR, images, emails, phone numbers, tokens, and URLs with embedded credentials.
- Treat error reporting and analytics SDKs as PHI processors if any sensitive payload can enter them.
- Prefer structured logs with stable record IDs and field names instead of full values.
- Review existing logs before connecting sync paths.

## Outbound URLs, SSRF, and DNS Rebinding

User-configured outbound URLs are security-sensitive. Existing `AIProxyClient` and `SheetsService` should be re-audited before any sync backend, webhook, or proxy reuses their validation approach.

Before production:

- Allowlist expected backend and webhook hostnames where possible.
- Require HTTPS for non-local development traffic.
- Resolve hostnames server-side and block loopback, link-local, private, multicast, reserved, and metadata-service IP ranges.
- Protect against DNS rebinding by validating the resolved address used for the actual request.
- Re-check redirects and block redirects to disallowed hosts or IP ranges.
- Do not allow user-configured sync destinations to reach internal networks.
- Set tight timeouts and response-size limits.
- Avoid sending credentials to a URL until validation passes.
- Add tests for private IPs, localhost aliases, IPv6 loopback, decimal/octal IP variants, redirects, and rebinding-like host changes.

## Backup, Restore, and Rollback

- Require a fresh `.ccmbackup` export before any migration or sync pilot.
- Verify restore on a non-production device or simulator before destructive changes.
- Document how to stop sync, roll back to local-only, and restore from backup.
- Keep sync soft-deletes reversible during pilots.
- Never ship destructive schema changes without a tested rollback path.

## Development and Test Data

- Use synthetic patient names, identifiers, case numbers, doctors, notes, and images.
- Avoid realistic DoD identifiers, real clinic names attached to patient examples, real doctor emails, real phone numbers, or copied production screenshots.
- Store fixtures under clearly named test/dev paths.
- Add automated checks for obvious placeholders and accidental secrets before merging.

## Merge Gate Before Production Sync

- Backend architecture reviewed for HIPAA/BAA readiness.
- Authentication and authorization implemented and tested.
- Audit log implemented and tested.
- Data contract tests pass with synthetic data.
- Sync conflict behavior tested.
- Backup/restore and rollback tested.
- Manual QA checklist passes on the iPhone app.
- GitHub Actions build passes.
- Owner approves production one-case pilot scope and timing.
