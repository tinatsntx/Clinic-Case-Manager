# In-House Lab Workflow Contract

Generated: 2026-06-08

This contract defines the first-class In-House Lab workflow target for `VISION.md`. It is documentation only: it does not change SwiftData schema, backend storage, web routes, sync behavior, production gates, or PHI handling. The row-level web/backend projection is defined separately in `docs/in-house-lab-row-sync-contract.md`.

## Existing iOS Capability

The iPhone app already treats in-house lab work as a real workflow:

- `Sources/Models_Lab.swift` defines `LabWorkLog`, `WorkSource.inHouseLab`, `LabWorkTaskType`, `LabWorkStatus`, task timing records, pause intervals, linked CDL case number, technician fields, card-photo reference, archive state, due date, and overdue helpers.
- `Sources/Views/LabView.swift` exposes `In-House Lab` quick log, queue, and completed views with case-card scan support, task selection, workload count, status changes, due dates, linked CDL case number, notes, timers, pause/resume, per-step timing, archive/restore, and audit refresh.
- `Sources/Services/LabWorkAuditService.swift`, `LabTaskPerformanceService.swift`, `LabDoctorRankingService.swift`, `LabPatientLinkService.swift`, and `OperationalReportingService.swift` support audit, timing estimates, doctor ranking, patient matching, and operational summaries.
- `Sources/Services/AppBackupService.swift` includes lab work logs in the local backup package, but current web import upload intentionally excludes lab logs.
- Existing tests cover lab card scanning, patient linking, task performance, timer auto-pause, operational reporting, and backup/restore paths.

## Workflow State Model

The first-class state model should keep the existing iOS lab statuses and display labels:

| Status key | Display label | Open queue? | Required behavior |
|---|---|---:|---|
| `received` | Received | yes | Work is logged and waiting to start. |
| `inProgress` | In Progress | yes | Timer can run and step-level timing may be active. |
| `onHold` | On Hold | yes | Timer is paused and the row remains visible. |
| `sentOut` | Sent Out | yes | Work moved outside the in-house bench but remains unresolved. |
| `completed` | Completed | no | Completed time and technician should be available when known. |
| `cancelled` | Cancelled | no | Row is no longer active but remains auditable. |

The first web parity implementation should not invent new statuses. If web copy needs short labels, use `In-House Lab`, `Lab Queue`, `Overdue Lab`, and `Completed Lab`.

## Required Fields

These fields are required for the first operational web/iOS parity contract:

| Field | Source today | Required for web MVP? | Notes |
|---|---|---:|---|
| Stable ID | `LabWorkLog.id` | yes | Use the existing UUID as the sync identity if row-level sync is added later. |
| Received date | `receivedAt` | yes | Drives queue ordering and same-day reporting. |
| Updated date | `updatedAt` | yes | Drives freshness labels. |
| Status | `statusKey` | yes | Must map only to the state model above. |
| Doctor | `doctorName` | yes | Use safe synthetic values in tests. |
| Patient display key | `patientDisplayKey` | yes | Sensitive clinical context; never log or screenshot real values. |
| Task types | `taskTypeKeys`, `primaryTaskTypeKey` | yes | Required for workload and report grouping. |
| Workload count | `workUnitCount`, `batchWorkCount` | yes | Required for timing estimates. |
| Due date | `dueAt` | yes | Required for overdue lab queue. |
| Timing | `startedAt`, `pausedAt`, `completedAt`, normalized timing summaries | yes | Required for throughput and turnaround summaries; raw encoded pause/step records stay out of the first web contract. |
| Linked CDL case number | `linkedCDLCaseNumber` | yes | Optional value, but the field must exist for reconciliation. |
| Technician | `createdByTech`, `completedByTech` | yes | Operational owner field; use role/name policy already accepted in iOS. |
| Note | `instructionNote` | no | Free text remains iOS-only until PHI/logging policy is approved. |
| Card photo | `cardPhotoRelativePath` | no | Image/file sync is excluded from the first web MVP. |

## Queues And Reports

In-House Lab must appear as its own workflow, not as a generic bench placeholder:

- Dashboard: show `In-House Lab` open count and `Overdue Lab` count from the existing iPhone operations snapshot until row-level lab sync exists.
- Lab queue: show open lab rows grouped by status, due/overdue state, doctor, and task type once row-level data is available.
- Doctor daily report: include lab work only after owner approval of the exact report placement; do not mix unfinished lab rows into CDL late-case sections.
- Executive reporting: include lab backlog, overdue lab count, completed count, average turnaround, timing outliers, and workload mix once row-level data is available.
- Audit: preserve metadata-only events for create, status change, timer pause/resume, step completion, archive/restore, and report inclusion. Do not log notes, images, raw scan text, tokens, or real identifiers.

## Web Parity MVP

The first safe runtime sequence is:

1. Add a read-only web `In-House Lab` operations view fed by `IPhoneDashboardSnapshot.counts.inHouseLab` and `overdueLab`.
2. Link the dashboard `In-House Lab` metric to that view and keep it disabled or clearly pending when no iPhone dashboard snapshot is available.
3. Prove desktop and mobile layout with synthetic snapshot counts only.
4. Only after that, follow the row-level `LabWorkLog` sync/import contract in `docs/in-house-lab-row-sync-contract.md` before adding backend storage or web editing.

This keeps the web useful without prematurely syncing lab notes, card photos, or raw scan data.

### Completed Web MVP Evidence

The read-only web `In-House Lab` operations view now exists and is linked from both the sidebar and dashboard metric. It shows only snapshot-backed open/overdue counts, snapshot freshness, web refresh freshness, lab workboard counts, and report-placement readiness. It does not expose row-level lab records.

## Safety Exclusions

The first web MVP must not:

- Sync or import lab notes, card photos, raw scan text, OCR output, image payloads, or backup packages.
- Create, edit, archive, or complete lab rows from the web until row-level auth, audit, and conflict behavior are specified.
- Treat iPhone dashboard counts as row-level proof.
- Claim true phone-browser parity until the lab view is tested at the standard phone-width viewports and, if required, on an owner-approved physical phone.
- Add production PHI claims without the existing owner/business GO gates.

## Next Slice

The row-level `LabWorkLog` web/backend sync or import contract now exists in `docs/in-house-lab-row-sync-contract.md`. The next implementation slice should add disabled-by-default backend/web validation for that projection without adding lab row storage, editing, notes, card photos, raw scan text, image payloads, or backup-package import.
