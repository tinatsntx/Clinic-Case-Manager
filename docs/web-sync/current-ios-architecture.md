# Current iOS Architecture

This document maps the current iOS app architecture from repo inspection. It is documentation only and does not introduce sync behavior.

## Repository Shape

- `Sources/` contains SwiftUI views, SwiftData models, services, and utilities.
- `Supporting/` contains app support files such as `Info.plist` and assets.
- `project.yml` is the XcodeGen source of truth. It defines an iOS 17 app target named `ClinicCaseManagerAgent` and a unit test bundle named `ClinicCaseManagerAgentTests`.
- `.github/workflows/build-ios-ipa.yml` builds an unsigned IPA on macOS runners for `main` changes to `Sources/**`, `Supporting/**`, `project.yml`, or the workflow itself.
- `.github/workflows/ai-proxy-ci.yml` runs Node 20 tests for `ai-proxy/**`, `render.yaml`, and the workflow.
- `ai-proxy/` is a Node backend for the existing AI import fallback, not a sync backend.

## App Launch and Persistence

`Sources/ClinicCaseManagerAgentApp.swift` creates the SwiftData `ModelContainer` during app launch and attaches it to `RootView`.

The persistent container registers:

- `Patient`
- `CaseRecord`
- `TaskItem`
- `CaseNote`
- `Appointment`
- `CDLCaseLog`
- `LabWorkLog`
- `DoctorContact`
- `DoctorDailyReportLog`
- `OperationalAsset`

If the persistent store cannot open, the app attempts an in-memory fallback container and shows a launch warning. Any web/sync work must not change this launch behavior without targeted tests and owner approval.

## Core Models

`Sources/Models.swift` defines patient/task/general case models:

- `Patient`: patient demographics and risk fields, including `last4`, contact fields, and timestamps.
- `CaseRecord`: general case records linked by `patientID`.
- `TaskItem`: task records with optional patient linkage and status.
- `CaseNote`: free-text notes.
- `Appointment`: dated appointments.

`Sources/Models_CDL.swift` defines the central CDL workflow record:

- `CDLCaseLog` has a stable unique `UUID` (`id`) and `createdAt` / `updatedAt` timestamps.
- Case identity and workflow fields include `date`, `direction`, `status`, `provider`, `patientId`, `caseType`, `priority`, `caseKey`, and `label`.
- Lab/order fields include `labName`, `docCaseId`, `product`, `tooth`, `shade`, `digitalCase`, `deliveryMode`, `shipDate`, `estimatedArrivalAtCdl`, `requestedReturnDate`, and `nextWalkoverDate`.
- Workflow dates include `sentToCdlAt`, `receivedFromCdlAt`, and `completedAt`.
- Import/evidence fields include `rxInstructionsRaw`, `chartingNotesRaw`, `needsReview`, `attachments`, and `notes`.
- Walkover handoff fields include `handoffBatchCode`, `handoffDeliveredAt`, `handoffDeliveredTo`, `handoffBoxCount`, `handoffNote`, and `handoffProofAttachments`.
- Helper logic computes normalized lab name, walkover status, proof completeness, queued walkover state, display status, turnaround days, and overdue-at-CDL state.

`Sources/Models_Lab.swift` defines in-house lab workflow data:

- `LabWorkLog` tracks lab work timing, task types, doctor/patient display keys, linked CDL case number, technician fields, source, card photo path, and archive status.
- Several enums and helper structs define source, lab task type, status, timing records, and pause intervals.

`Sources/Models_DoctorReports.swift` defines doctor report configuration and send logs:

- `DoctorContact`
- `DoctorDailyReportLog`

`Sources/Models_OperationalAssets.swift` defines equipment/system records:

- `OperationalAsset` tracks equipment, software/system URLs, ownership, due dates, service metadata, and reminder state.
- `OperationalAssetBootstrapService` installs starter records. These are scaffolding, not authoritative operational inventory data.

## CDL Workflows

### Case List

`Sources/Views/CDLCasesView.swift` queries `CDLCaseLog` rows and provides filters, search, add, import paperwork, receive sheet, walkover batching, swipe receive, and delete actions.

Critical behavior:

- List filtering and attention counts depend on `status`, dates, `needsReview`, and quality checks.
- Quick receive uses `CDLCaseWorkflowService.applyReceive`, logs an audit event, and may auto-post to Sheets.
- Deletes remove SwiftData rows and log audit events.

### Case Detail

`Sources/Views/CDLCaseDetailView.swift` edits a single `CDLCaseLog`.

Critical behavior:

- Save validates patient identifiers and uses `CDLCaseWorkflowService.normalizeOperationalState`.
- Changes are summarized through `CDLCaseAuditService.changeSummary`.
- Attachments and handoff proof photos are managed through `ImageStorageService`.
- Saved rows may auto-post to the Google Sheets webhook.
- The audit trail is shown from file-backed audit events.

### Import Paperwork

`ImportPaperworkSheet` in `Sources/Views/CDLCasesView.swift` handles OCR/import flows.

Critical behavior:

- Parser-first flow uses `CDLParsers` and patient identity evidence rules.
- AI fallback uses `AIProxyClient` only when configured/enabled and sends requests with `redaction_mode: minimize`, `retention: none`, and `response_format: strict_json`.
- Incoming duplicate case numbers can update an existing row; outgoing duplicate creation is blocked.
- Imported rows log audit events, may save case photos, and may auto-post to Sheets.

### Receive Case Sheet

`ReceiveCDLCaseSheet` in `Sources/Views/CDLCasesView.swift` supports receiving open CDL cases by case number, keyboard-wedge scanner input, camera barcode scanning, notes, attachments, and finish-receiving prompts for doctor reports.

Critical behavior:

- `CDLCaseWorkflowService.applyReceive` changes direction/status/date fields and appends receive notes.
- Barcode and keyboard scan handling is covered by `ReceiveBarcodeScanService` tests and integration tests.
- Receive actions log audit events and may auto-post to Sheets.

### Reports

Reporting is split across `DailySummaryView`, `OperationalReportingService`, `ExecutiveReportPDFService`, `DailyLabReportPDFService`, `CaseStatusPrintoutPDFService`, `CaseCoveragePrintoutService`, and `DoctorDailyReportService`.

Critical behavior:

- Reports may include patient identifiers because clinical staff use them to reconcile work.
- Doctor daily reports use configured doctor contacts and write `DoctorDailyReportLog` records.
- Report logic depends on workday calculations, status normalization, provider matching, and duplicate guards.

### Backup and Restore

`Sources/Services/AppBackupService.swift` exports a `.ccmbackup` package containing `metadata.json` and referenced images.

Critical behavior:

- Current package schema version is `5`; legacy schema version is `1`.
- Export includes patients, case records, tasks, notes, appointments, CDL cases, lab work logs, doctor contacts, doctor report logs, operational assets, and image filenames.
- Restore replaces local data by deleting existing records and inserting records from the backup payload.
- Restore writes referenced images, saves the context, backfills patients from cases, and purges stored PHI-like OCR dumps through `CDLPrivacyService`.
- Any future migration or sync rollout must require a current export/backup, rollback plan, and manual validation gate.

### Google Sheets Webhook

`Sources/Services/SheetsService.swift` posts CDL and lab payloads to a user-configured HTTPS endpoint when auto-post is enabled.

Current inspection note:

- Validation requires a non-empty HTTPS URL with a host.
- It does not currently document DNS resolution, private IP blocking, or DNS-rebinding protection.
- Future sync or webhook URL handling must re-audit SSRF and DNS-rebinding risk instead of copying this pattern blindly.

### AI Proxy

`Sources/Services/AIProxyClient.swift` posts AI import fallback requests to a user-configured endpoint.

Current inspection note:

- Tokens are stored via Keychain.
- Non-local HTTP is blocked; local HTTP is allowed for `localhost`, `127.0.0.1`, or `::1`.
- Base URLs can be normalized to `/v1/cdl/extract-fields`.
- It does not currently document DNS resolution, private IP blocking, or DNS-rebinding protection.
- Future sync endpoints must have a stricter outbound URL policy before accepting user-configured destinations.

### Audit Logs and File Protection

- `CDLCaseAuditService` writes case audit events to `cdl_case_audit_log.json` in the app documents directory with file protection.
- `LabWorkAuditService` writes lab audit events similarly.
- `ImageStorageService` stores managed images on-device or in a selected external folder and applies file protection where possible.
- `Sources/Utilities/FileProtection.swift` applies document-directory file protection.
- App Lock lives under `Sources/Utilities/AppLock.swift` and must not be weakened by sync work.

## Existing Test Coverage

Tests cover backup/restore, CDL parsing, case workflow, case search, walkover batching, receive barcode scanning, patient identity formatting/evidence, patient case linking, AI extraction mapping, doctor reports, doctor contact sync/dedupe, operational assets, image storage, lab workflows, and reporting.

Any future web/sync PR must add targeted tests before touching runtime behavior.

## Must Not Change Without Tests

- `ModelContainer` registration and app launch fallback behavior.
- SwiftData model fields, uniqueness constraints, and migrations.
- `CDLCaseLog` identity, timestamps, status/direction/date normalization, patient identifier rules, and `caseKey` behavior.
- Backup/export/restore schema and replacement behavior.
- App Lock and file protection behavior.
- Import paperwork parser and AI fallback behavior.
- Receive case sheet scanner and status transition behavior.
- Doctor daily report recipient, duplicate guard, and send log behavior.
- Google Sheets webhook payloads and auto-post gates.
- AI proxy URL, token, redaction, retention, and request behavior.
- Audit event storage, detail text, and file-protection behavior.
- GitHub Actions build and AI proxy CI workflows.
