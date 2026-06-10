# Clinic Case Manager Vision

Generated: 2026-06-08

Clinic Case Manager (CCM) exists to make clinic dental-lab case work visible, fast, safe, and accountable. The product should reduce memory work, side-channel status chasing, and inconsistent card-based tracking by giving the lab, doctors, schedulers, and leadership one operational picture of every case.

## North Star

A technician can log or update a case in seconds. A doctor can see what is at CDL, what returned today, what is late, and what needs review without asking the lab for a manual status check. Leadership can see throughput, backlog, late returns, and workflow risk without hand-building a report. Implementation agents can improve the system without guessing because the desired loops, safety gates, and stop conditions are written down.

The web app should become a phone-ready, cross-platform command center that can eventually perform every owner-approved iOS app workflow from Chrome, Safari, Edge, or another supported browser. If the native iPhone app is unavailable, or if the owner moves to Android, the web app should keep clinic/lab work moving with the same operational capabilities, subject to browser/device limits and the same PHI, sync, audit, and safety gates.

## Product Promise

CCM turns case tracking into a closed loop:

`capture -> validate -> sync -> report -> reconcile -> alert -> improve`

A feature is not complete just because a screen exists. A feature is complete when the workflow has a clear owner, a fast entry path, a reliable status model, a safe sync/reporting path, an audit trail where appropriate, and a test or gate that can push back when the loop is wrong.

Codex completion is not a one-ticket handoff. Codex should keep looping back to this vision, selecting the next unmet goal, shipping the smallest safe step, updating state, and repeating until all goals are complete or a hard blocker is recorded.

## Who CCM Serves

- The in-house lab technician who needs the fastest possible way to record work while staying focused on actual lab output.
- Doctors and dentists who need timely case status, late-case awareness, and clear return/rework signals.
- Schedulers and assistants who need dependable status context while keeping the official scheduling system as the source of truth.
- Clinic leadership who need trend-level visibility across open backlog, turnaround, late returns, and quality-review load.
- Staff using iPhone, Android, desktop, or shared clinic devices who need the web app to be a dependable fallback when the native iOS app is unavailable or not desired.
- Codex and other implementation agents that need a durable product charter, not only one-off prompts.

## Core Jobs To Be Done

1. **Quick case capture.** Logging must be faster than paper cleanup, memory recall, or a spreadsheet. Default to short forms, sensible defaults, scanner-friendly input, and low-friction edit flows.
2. **CDL case tracking.** Track sent, due, received, completed, rework, late, and review states clearly enough that daily action is obvious.
3. **In-House Lab tracking.** Treat in-house lab work as first-class work, not a generic bench placeholder. Use visible language like `Lab` and `In-House Lab`.
4. **Doctor daily reports.** Generate doctor-specific status reports with completed/received work, currently-at-CDL items, open items, and late cases.
5. **Web/iOS capability parity.** Make the web app the cross-platform priority surface. It should eventually support every owner-approved iOS app workflow, including phone-browser use on iPhone and Android, while respecting browser limits, feature gates, sync safety, and local-device constraints.
6. **Safe import and sync.** Import and sync should be count-first, metadata-minimized, idempotent where possible, conflict-aware, and disabled by default until proven with synthetic data.
7. **Executive reporting.** Produce leadership-level summaries that show completion rate, backlog, overdue work, on-time return performance, workflow mix, quality review load, and recommended actions.
8. **Security by default.** PHI, credentials, tokens, logs, screenshots, and backups must be treated as sensitive. Safety and privacy gates are product features, not implementation overhead.

## Goal Loops

Designing the loop is half the product. Every high-value workflow needs something inside the loop that can say no.

### Autonomous Completion Loop

- **Goal:** Keep Codex working through the vision until every goal is complete or a hard blocker is recorded.
- **Loop:** Read vision -> find unmet goal -> choose smallest safe slice -> implement -> test -> commit/push -> update handoff -> re-read vision -> repeat.
- **Can say no:** branch/PR drift, failed tests, unclear owner decision, PHI/compliance block, blocked credential/device/vendor action, or no safe next slice.

### Case Capture Loop

- **Goal:** Get a case into CCM with minimum typing and maximum reliability.
- **Loop:** Open quick entry -> capture patient/case/provider/status/date fields -> validate required fields -> save -> surface in the correct queue/report.
- **Can say no:** required-field validation, date sanity checks, duplicate detection, build/tests, and no-PHI-in-test-data rules.

### Receive / Rework Loop

- **Goal:** Make returned cases actionable immediately.
- **Loop:** Scan or select case -> mark received -> choose completed or rework -> update timestamps/status -> refresh doctor/lab/report views.
- **Can say no:** barcode duplicate guard, role permissions, conflict detection, timestamp checks, and regression tests for status transitions.

### Doctor Report Loop

- **Goal:** Give doctors a reliable daily status without manual formatting.
- **Loop:** Group cases by doctor/date -> generate report draft -> review recipients -> send or copy/download -> audit delivery status.
- **Can say no:** recipient validation, duplicate-send guard, report preview tests, and no automatic email sending until intentionally enabled and proven safe.

### Mobile Web Parity Loop

- **Goal:** Make the web app a phone-ready fallback that can eventually perform every owner-approved iOS workflow.
- **Loop:** Pick an iOS workflow -> define web data/safety contract -> build responsive web flow -> test desktop/mobile browsers -> prove fallback on phone -> document gaps.
- **Can say no:** missing mobile UX proof, unsupported browser API, unsafe PHI handling, offline gap, weak auth, untested Android/iPhone browser behavior, or missing parity checklist.

### Web Sync Loop

- **Goal:** Keep iPhone and web views converging without losing local work.
- **Loop:** authenticate -> pull changes -> detect conflicts/tombstones -> push local projections -> preserve unresolved conflicts -> update cursor only when safe.
- **Can say no:** account-scoped state keys, projection fingerprints, batch limits, redirect rejection, approved-host validation, conflict tests, and disabled-by-default feature flags.

### Import Loop

- **Goal:** Move legacy/iPhone backup CDL data into web safely.
- **Loop:** create one-time session -> upload metadata-minimized package -> dry run -> show counts/warnings -> commit -> verify -> cleanup -> restore gates.
- **Can say no:** max byte limits, path traversal rejection, metadata-only projection, admin/session controls, idempotency tests, smoke runner, and log/secret scans.

### Production PHI Loop

- **Goal:** Prevent rehearsal or synthetic systems from being mistaken for PHI production.
- **Loop:** preflight -> smoke -> restore proof -> log review -> owner evidence review -> PHI gate -> owner GO -> limited pilot.
- **Can say no:** BAA/vendor posture, clean resource separation, MFA/OIDC config, restore/log ownership, rollback owner, production preflight, and explicit owner approval before real PHI entry.

### Agent Implementation Loop

- **Goal:** Let Codex move quickly without drifting or stopping after one commit.
- **Loop:** Use planner/reviewer/tester/docs agents -> ship next safe slice -> test -> push -> update state -> choose next unmet goal -> continue.
- **Can say no:** failing tests, CI, secret/PII scan, PHI gate, unclear production safety, missing credentials, paid actions, destructive data changes, or force-push/rewrite-history risk.

## Non-Goals

- Do not replace the official VA scheduling or appointment source of truth. CCM may record the booked appointment for an active case and calculate useful suggested windows, but it must not become a shadow scheduling system.
- Do not ask for or store more PHI than the workflow truly needs.
- Do not make a giant shared spreadsheet the operational source of truth.
- Do not enable real PHI sync, import, background sync, or production data entry until the explicit owner GO and recorded safety gates are satisfied.
- Do not assume web parity means copying every iOS implementation detail. The web app must match the operational capability, while adapting to browser/mobile constraints and keeping safety gates intact.
- Do not log secrets, bearer tokens, JWTs, credentialed URLs, raw payloads, screenshots with sensitive data, or real patient identifiers.
- Do not treat a prompt as done until there is a durable loop, test, gate, or handoff entry that keeps the behavior from regressing.

## Product Principles

1. **Fast beats fancy.** The best UI is the one that gets the lab back to work.
2. **One operational truth.** Separate views are fine; conflicting status sources are not.
3. **Web as universal fallback.** The web app is the priority cross-platform surface for iPhone browser, Android browser, desktop, and shared-device use. Native iOS can remain best for device-native capture, but web must close capability gaps.
4. **Count first, details only when needed.** Especially for imports, reports, and admin tools, show safe summaries before exposing sensitive details.
5. **Feature flags are safety tools.** Risky sync/import/production paths start disabled and stay gated until evidence says otherwise.
6. **Audit without oversharing.** Record what happened and who/what initiated it, but do not put sensitive payloads in logs.
7. **Official systems stay official.** CCM should augment scheduling and clinical workflows, not pretend to replace the VA source of truth.
8. **Every loop needs pushback.** Tests, type checks, validation, role gates, conflict handling, and preflights are how agents avoid agreeing with themselves on repeat.

## Success Metrics

- Median case logging time decreases.
- Fewer cases depend on memory, handwritten cards, or chat/email status chasing.
- Daily doctor reports are accurate, doctor-specific, and fast to review.
- Open backlog, late cases, rework cases, and quality-review items are visible without manual spreadsheet work.
- Every owner-approved iOS workflow has a web parity status: complete, partial, blocked by browser/device constraints, or intentionally iOS-only.
- Phone-browser smoke tests prove the web app can support core clinic operations on iPhone and Android browsers.
- `docs/vision-goal-loop-status.md` records the current web/iOS/phone-browser parity matrix, phone smoke checklist, blockers, and next safe slice after every pushed commit.
- Codex progress reports name the next unmet vision goal and continue the loop after each pushed commit unless blocked.
- Sync/import paths are idempotent or conflict-aware and preserve unresolved work.
- Restore drills, production preflights, audits, builds, tests, and secret/PII scans pass before risky changes ship.
- Real PHI use begins only after owner GO and recorded production-safety evidence.

## Current Priority Themes

1. Owner directive (2026-06-10): full iOS-capability parity on the phone-browser web app is the top goal. Tina must be able to do everything the iPhone app can do from Chrome on a phone if the iPhone app is unavailable or she moves to Android. This has two halves that both count: (a) workflow/screen parity, and (b) data continuity — records that today live only on the iPhone (patients, tasks, equipment, row-level lab work, photos) must reach the synced backend through gated, safety-reviewed contracts, or the web fallback cannot take over.
2. Make the agent loop continuously from `VISION.md`: identify the next unmet goal, ship it safely, update handoff, then repeat until complete or blocked.
3. Keep web/iPhone CDL workflow parity moving in small safe slices.
4. Keep the clean PHI production path separate from rehearsal/synthetic systems.
5. Finish pilot-safe iPhone/web sync UX only behind explicit gates.
6. Improve doctor, report, receive, rework, lab, and leadership workflows before adding broad new modules.
7. Maintain `CHATGPT_CODEX_HANDOFF.md` as the implementation audit trail and `VISION.md` as the product compass.

## Definition Of Done

A CCM change is done when it is useful, safe, and durable:

- It improves a real clinic/lab loop.
- It does not add unnecessary PHI exposure.
- It has the smallest practical scope.
- It includes tests, docs, gates, or validation appropriate to the risk.
- It updates the handoff when it changes current state or next steps.
- It names the next unmet vision goal so Codex continues looping instead of stopping after one commit.
- For user-facing workflows, it states whether web, iOS, and phone-browser parity are complete, partial, blocked, or intentionally out of scope.
- It can be explained clearly to the owner, a doctor, a scheduler, and the next implementation agent.
