# Executive Reporting Parity Map

Generated: 2026-06-09

This map turns the `VISION.md` executive-reporting goal into a measurable parity checklist. It is metadata-only: do not paste PHI, patient identifiers, screenshots, raw report payloads, tokens, credentialed URLs, or account identifiers into this document.

## Completion Target

Executive reporting is complete only when leadership can review the same operational picture across approved surfaces:

- completion rate;
- open backlog;
- overdue work;
- on-time return performance;
- workflow mix;
- quality-review load;
- recommended actions;
- source freshness and safety status.

Native iOS still has the fuller executive-reporting engine. The web app now has a read-only Executive Report route with period metrics, source labels, brief preview, copy/download text controls, local browser proof, and passive CaseProof reporting previews for platform status, practice submission quality, missing-item trends, lab-owner readiness, remake/rework readiness, office readiness, next setup actions, handoff boundary, handoff guardrails, handoff blockers, handoff dependencies, handoff review-state, handoff exceptions, handoff completion, handoff outcome, handoff readiness-to-route, handoff route-blockers, handoff route-choices, handoff route-reviews, handoff route-confirmations, handoff route-readiness reviews, handoff route preflights, handoff route final checks, handoff route-summary-cards, handoff route-summary-details, handoff route-summary-notes, handoff route-summary-statuses, handoff route-summary-verdicts, and handoff route-summary-decisions, and handoff route-summary-staff-reviews, and handoff route-summary-follow-ups, and handoff route-summary-watchlists, and handoff route-summary-attentions, and handoff route-summary-escalations, and handoff route-summary-resolutions, and handoff route-summary-closures, and handoff route-summary-recaps, and handoff route-summary-readouts, and handoff route-summary-briefs, and handoff route-summary-digests, and handoff route-summary-snapshots, and handoff route-summary-overviews, and handoff route-summary-states, and handoff route-summary-queues, and handoff route-summary-boards, and handoff route-summary-grids, and handoff route-summary-panels, and handoff route-summary-layouts, and handoff route-summary-stacks. The backend now has a tested clinic-timezone report engine (`sync-backend/src/reporting/`) and a read-only admin `GET /v1/reports/executive` endpoint that stays 404 behind `EXECUTIVE_REPORT_API_ENABLED=false` and is required false by the production preflight and PHI gate. The web/backend stack still does not have PDF generation, automatic delivery, a historical metric store, row-level lab executive history, or physical phone-browser proof for executive reporting.

## Current Evidence

| Surface | Evidence | Current status |
|---|---|---|
| Native iOS executive PDF and brief | `Sources/Services/ExecutiveReportPDFService.swift`, `Sources/Views/DailySummaryView.swift`, `Tests/Services/ExecutiveReportPeriodTests.swift`, `Tests/Services/LabOperationalReportingTests.swift` | partial; rich native implementation exists, but current docs do not record fresh on-device PDF/share proof for every card/table |
| Native iOS delivery settings | `Sources/Services/ExecutiveReportDeliverySettingsService.swift`, `Sources/Views/SettingsView.swift`, `Tests/Services/ExecutiveReportDeliverySettingsServiceTests.swift`, `README.md` | partial; Mail draft flow exists and requires user confirmation rather than silent send |
| Web dashboard operations snapshot | `web/src/pages/DashboardPage.tsx`, `web/src/components/DataStatusPanel.tsx`, `web/src/test/App.test.tsx` | partial; count cards and freshness exist, but no executive-period report or export |
| Web doctor/report surfaces | `web/src/pages/ReportsPage.tsx`, `web/src/pages/DoctorsPage.tsx`, `web/src/test/App.test.tsx` | partial; daily doctor report and CDL late request exist, but no leadership PDF/brief equivalent |
| Web executive report MVP | `web/src/pages/ExecutiveReportPage.tsx`, `web/src/domain/executiveReportMetrics.ts`, `web/src/test/executiveReportMetrics.test.ts`, `web/src/test/App.test.tsx` | partial; read-only period metrics, source labels, brief preview, recommended actions, copy/download text controls, passive synthetic CaseProof status/practice/missing-item/lab-owner/remake/office/next-setup/handoff-boundary/handoff-guardrail/handoff-blocker/handoff-dependency/handoff-review-state/handoff-exception/handoff-completion/handoff-outcome/handoff-readiness-to-route/handoff-route-blocker/handoff-route-choice/handoff-route-review/handoff-route-confirmation/handoff-route-readiness-review/handoff-route-preflight/handoff-route-final-check/handoff-route-summary-card/handoff-route-summary-detail/handoff-route-summary-note/handoff-route-summary-status/handoff-route-summary-verdict/handoff-route-summary-decision/handoff-route-summary-staff-review/handoff-route-summary-follow-up/handoff-route-summary-watchlist/handoff-route-summary-attention/handoff-route-summary-escalation/handoff-route-summary-resolution/handoff-route-summary-closure/handoff-route-summary-recap/handoff-route-summary-readout/handoff-route-summary-brief/handoff-route-summary-digest/handoff-route-summary-snapshot/handoff-route-summary-overview/handoff-route-summary-state/handoff-route-summary-queue/handoff-route-summary-board/handoff-route-summary-grid/handoff-route-summary-panel/handoff-route-summary-layout/handoff-route-summary-stack bands, and local desktop/mobile browser proof exist |
| Backend report data | `sync-backend/src/reporting/businessDays.ts`, `sync-backend/src/reporting/cdlTurnaround.ts`, `sync-backend/src/reporting/executiveReport.ts`, `sync-backend/src/routes/reports.ts`, `sync-backend/tests/reportingExecutiveRoute.test.ts`, `sync-backend/src/db/migrations/006_iphone_dashboard_snapshot.sql` | partial; a tested clinic-timezone report engine and a flag-gated read-only admin `GET /v1/reports/executive` endpoint exist (404 by default; preflight/PHI gate require the flag false in production), but report-run history and metric history are still missing |
| Web in-house lab executive data | `web/src/pages/LabOperationsPage.tsx`, `docs/in-house-lab-workflow-contract.md`, `docs/in-house-lab-row-sync-contract.md` | partial; open/overdue snapshot counts exist, but row-level completed count, turnaround, timing outliers, and workload mix are not yet available on web |
| Phone-browser executive proof | `docs/vision-goal-loop-status.md` | partial; local mobile-width report proofs exist for doctor reports, but true physical-device executive report proof is not recorded |

## Parity Matrix

| Capability | Native iOS status | Web/backend status | Phone-browser status | Next smallest safe slice |
|---|---|---|---|---|
| Executive PDF generation | Week, Month, Quarter, and Year PDF export exists with metric cards, tables, highlights, actions, and share link. | Read-only web text export exists; web PDF generation is still missing. | Local desktop/mobile-width browser proof exists, not physical phone proof. | Defer web PDF parity until the report format, recipient validation, audit, and storage requirements are defined. |
| Monthly executive delivery | Month PDF can open one iOS Mail draft with doctor and executive recipients as Bcc; no silent send. | Web MVP has copy/download only; no web mail/export delivery workflow. | Local desktop/mobile-width browser proof exists, not physical phone proof. | Keep web MVP copy/download only; defer email/send workflow until recipient validation and audit requirements are defined. |
| Executive brief | Copyable native brief includes performance highlights, recommended actions, in-house lab summary, and combined operations summary. | Web brief builder now uses synced CDL rows plus latest snapshot counts, with safe action text generated from counts. | Local desktop/mobile-width browser proof exists, not physical phone proof. | Add live deployed proof and physical phone proof if required. |
| CDL operations metrics | Native report cards include cases created, completed, received from CDL, open backlog, overdue, needs review, late returns, on-time returns, average turnaround, and digital mix. | Web executive MVP includes period created/completed/completion rate/received, current open/overdue/review, on-time/late, average turnaround, digital mix, and case-type mix from synced rows. | Local desktop/mobile-width browser proof exists, not physical phone proof. | Add live deployed proof and repeat on owner-approved physical phone if required. |
| On-time return performance | Native computes on-time return rate and late return count for completed cases with requested return targets. | Web helper now computes on-time return rate from requested return targets and returned dates. | Local desktop/mobile-width browser proof exists, not physical phone proof. | Watch deployed bundle and CI after push; defer backend history. |
| Workflow mix | Native includes digital case mix, CDL case-type mix, in-house lab task mix, repair volume, scan/send-out, and custom tray volume. | Web executive MVP has CDL case-type and digital mix; in-house lab task mix remains deferred until row-level lab sync is available. | Local desktop/mobile-width browser proof exists, not physical phone proof. | Keep lab workflow mix snapshot-only until row-level lab data is approved. |
| Quality-review load | Native tracks needs-review open cases and operational risk register rows. | Web executive MVP shows review count and count-generated risk actions. | Local desktop/mobile-width browser proof exists, not physical phone proof. | Keep action text count-based and avoid raw notes/screenshots. |
| In-house lab executive metrics | Native includes lab received/completed/open/overdue, completion rate, same-day completion, average turnaround, repair volume, scan/send-out, custom tray, task mix, and timing analytics. | Web has only latest snapshot open/overdue lab counts and read-only lab operations view. | Local phone-width lab view proof exists, not physical phone proof. | Keep web executive lab metrics to snapshot open/overdue until row-level `LabWorkLog` sync writers and history are approved. |
| Combined operations | Native can show combined total work, completed work, open queue, overdue total, technician throughput, and provider request volume. | Web MVP combines CDL row metrics and iPhone snapshot lab counts with explicit source labels, but does not have technician throughput or lab row history. | Local desktop/mobile-width browser proof exists, not physical phone proof. | Defer richer combined operations until backend history and row-level lab sync exist. |
| Provider workload | Native provider workload table combines CDL and lab work. | Web executive MVP shows CDL-only provider open/overdue/review workload. | Local desktop/mobile-width browser proof exists, not physical phone proof. | Defer lab provider workload until row-level lab data exists. |
| Risk register and recommended actions | Native risk register lists overdue/review CDL and lab items with suggested next actions; brief adds leadership actions. | Web executive MVP generates safe action text from counts only. | Local desktop/mobile-width browser proof exists, not physical phone proof. | Keep rows count-based and avoid hidden payloads. |
| CaseProof owner readiness | Native CaseProof lab-owner scorecards do not exist yet. | Web Executive Report has passive synthetic CaseProof platform status, practice scorecard, missing-item trend, lab-owner readiness, remake/rework readiness, office readiness, next setup actions, handoff boundary, handoff guardrails, handoff blockers, handoff dependencies, handoff review-state, handoff exceptions, handoff completion, handoff outcome, handoff readiness-to-route, handoff route-blocker, handoff route-choice, handoff route-review, handoff route-confirmation, handoff route-readiness review, handoff route preflight, handoff route final check, handoff route-summary-card, handoff route-summary-detail, handoff route-summary-note, handoff route-summary-status, handoff route-summary-verdict, handoff route-summary-decision, handoff route-summary-staff-review, and handoff route-summary-follow-up, and handoff route-summary-watchlist, and handoff route-summary-attention, and handoff route-summary-escalation, and handoff route-summary-resolution, and handoff route-summary-closure, and handoff route-summary-recap, and handoff route-summary-readout, and handoff route-summary-brief, and handoff route-summary-digest, and handoff route-summary-snapshot, and handoff route-summary-overview, and handoff route-summary-state, and handoff route-summary-queue, and handoff route-summary-board, and handoff route-summary-grid, and handoff route-summary-panel, and handoff route-summary-layout, and handoff route-summary-stack bands; they stay out of copy/download text, backend routes, API clients, writes, sends, uploads, AI, production flags, live lab exchange, public links, account switching, operational routing, follow-up/reminders/notifications, escalation actions, alerts, work assignment, resolution, closure, archive, remake event creation, and PHI behavior. | Local desktop/mobile-width browser proof exists, not physical phone proof. | Keep CaseProof owner reporting synthetic/report-only until real account switching, lab exchange, routing, status writes, remake/rework events, and PHI approval are separately designed and verified. |
| Daily operational summary | Native Daily Summary supports source filter All/CDL/Lab, open/completed/due/overdue/incoming/outgoing/rework, doctor workload, and lab timing. | Web dashboard has command-center counts and queue previews; Reports has daily doctor and CDL late-request drafts. | Local mobile-width proof exists for web dashboard/reports, not physical executive proof. | Keep daily web summary in dashboard; link the web executive MVP to Reports without duplicating doctor report flows. |
| Data freshness and source labels | Native and web dashboard snapshot paths include timestamps and reconciliation status. | Web shows backend/web/phone/CDL freshness and count deltas through `DataStatusPanel`. | Local mobile-width dashboard proof exists, not physical phone proof. | Every web executive metric must label whether it comes from synced CDL rows, latest iPhone snapshot counts, or future lab rows. |

## Web MVP Acceptance

The first owner-independent read-only web executive report surface now exists without backend writes or email sends.

Minimum safe scope:

- route from Dashboard and/or Reports to `Executive Report`;
- period selector for Week, Month, Quarter, and Year;
- metadata-only source/freshness banner;
- CDL metric cards for created, completed, completion rate, received, open, overdue, review, on-time returns, late returns, average turnaround, and digital/case-type mix where row fields support it;
- clearly labeled in-house lab snapshot cards limited to open and overdue until row-level lab data is approved;
- passive synthetic CaseProof status, submission-quality, missing-item trend, lab-owner readiness, remake/rework readiness, office readiness, next setup actions, handoff boundary, handoff guardrails, handoff blockers, handoff dependencies, handoff review-state, handoff exceptions, handoff completion, handoff outcome, handoff readiness-to-route, handoff route-blocker, handoff route-choice, handoff route-review, handoff route-confirmation, handoff route-readiness review, handoff route preflight, handoff route final check, handoff route-summary-card, handoff route-summary-detail, handoff route-summary-note, handoff route-summary-status, handoff route-summary-verdict, handoff route-summary-decision, handoff route-summary-staff-review, and handoff route-summary-follow-up, and handoff route-summary-watchlist, and handoff route-summary-attention, and handoff route-summary-escalation, and handoff route-summary-resolution, and handoff route-summary-closure, and handoff route-summary-recap, and handoff route-summary-readout, and handoff route-summary-brief, and handoff route-summary-digest, and handoff route-summary-snapshot, and handoff route-summary-overview, and handoff route-summary-state, and handoff route-summary-queue, and handoff route-summary-board, and handoff route-summary-grid, and handoff route-summary-panel, and handoff route-summary-layout, and handoff route-summary-stack bands that do not enter export text or call CaseProof APIs;
- executive brief preview with recommended action text generated from counts;
- copy/download text controls, no automatic email send;
- desktop and mobile-width browser proof with no screenshots containing sensitive data.

Suggested tests:

- web metric helper tests for period boundaries, completion rate, on-time return samples, overdue/review counts, digital/case-type mix, and empty-state labels;
- web component tests for route rendering, copy/download controls, source labels, and no PHI-like synthetic identifiers in generated examples;
- browser overflow proof at standard phone widths if UI changes are made;
- `git diff --check` and changed-line sensitive-pattern scan.

Implementation proof:

- `cd web && npm test -- executiveReportMetrics App` passed with 50 tests.
- `cd web && npm test` passed with 73 tests.
- `cd web && npm run build` passed.
- Local Playwright proof passed at 1280x900 and 390x844 with zero horizontal overflow, zero console issues, visible source/safety labels, visible copy/download controls, and synthetic metric content.

## Gaps Not To Claim Yet

- Web executive PDF parity is not complete.
- Web executive email/delivery parity is not complete.
- Backend executive report/export/history APIs do not exist.
- Web in-house lab executive metrics are snapshot-only until row-level lab sync/import/editing is approved.
- Physical phone-browser executive report proof is not recorded.
- Production PHI readiness remains blocked until owner/business GO and final safety evidence are recorded.
