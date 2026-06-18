# CaseProof Platform Vision

Generated: 2026-06-18
Supersedes: the 2026-06-08 `VISION.md` after owner approval.

## Why this vision exists

Clinic Case Manager started as the doctor-office / clinic-side command center for dental-lab case work. The next product direction is larger:

**CaseProof is the platform that connects doctor offices and dental labs around complete, accountable lab cases.**

The platform has two named modules:

- **Clinic Case Manager (CCM):** doctor-office / clinic-side module for creating, sending, tracking, receiving, reporting, and reconciling lab cases.
- **CaseProof Dental:** dental-lab-side module for intake review, required-information validation, missing-info holds, production readiness, remake/rework documentation, and dentist scorecards.

The platform must let a clinic send a case to **any lab**. If the destination lab has CaseProof Dental, the handoff is structured, automatic, and bidirectional. If the destination lab does not have CaseProof, CCM still works through a universal send packet: printable/downloadable PDF, email/mailto handoff, manual tracking, and optional no-login response links where safe.

The platform must eventually use AI to help verify that a case packet is complete before it is shipped or accepted: not as diagnosis, not as treatment planning, and not as an unreviewed automatic decision, but as a human-reviewed operational completeness assistant.

## North Star

A doctor office can create a lab case once, send it to any lab, and know exactly what is missing, what was sent, what was accepted, what is late, what came back, and what needs rework.

A dental lab can receive a complete case packet, block production when required information is missing, request missing information without side-channel chaos, and document remake/rework causes without blame games.

A technician, assistant, doctor, scheduler, lab manager, and owner can see the same case truth through the module that matches their job.

## Product Promise

CaseProof turns dental-lab handoff into a closed loop:

`capture -> verify -> route -> accept/hold -> produce -> receive -> remake/rework -> scorecard -> improve`

A feature is not complete because a screen exists. A feature is complete when the workflow has:

- a clear owner;
- a fast entry path;
- account/workspace isolation;
- a reliable status model;
- safe routing to CaseProof and non-CaseProof labs;
- a checklist or AI-assisted review path where appropriate;
- an audit trail that does not overshare PHI;
- tests, flags, or gates that can push back when the loop is wrong.

## Product Modules

### 1. Clinic Case Manager: doctor-office / clinic-side module

CCM remains the office-side operating system for dental-lab cases.

It should support:

- quick case capture;
- patient/case/provider/lab tracking;
- sending cases to any lab;
- tracking cases sent to unmanaged labs;
- seamless exchange with CaseProof labs;
- receiving returned cases;
- rework/remake awareness;
- doctor queues;
- in-house lab work;
- tasks/patients/equipment where already in scope;
- daily doctor reports and executive reporting;
- phone-browser parity with the iPhone app;
- AI-assisted case-packet review as an upgrade path.

### 2. CaseProof Dental: dental-lab-side module

CaseProof Dental is the lab-facing product.

It should support:

- incoming case intake;
- restoration-specific requirements;
- missing-info holds;
- production readiness approval;
- case-packet evidence review;
- dentist/practice communication;
- return/ship status;
- remake/rework root-cause tracking;
- dentist submission-quality scorecards;
- lab-owner reporting;
- optional AI-assisted review of submitted/received case photos and files.

### 3. Shared CaseProof backend

The backend must become the shared case-exchange layer, not just a CDL sync backend.

It must eventually support:

- separate organizations/accounts;
- user memberships and roles per organization;
- strict VA account isolation;
- separate doctor-office accounts;
- separate lab accounts;
- clinic-lab connections;
- unmanaged lab routing;
- CaseProof lab routing;
- shared case packets;
- requirement templates;
- missing-info requests;
- AI review runs and human overrides;
- remake/rework events;
- metadata-only audit trails;
- disabled-by-default rollout flags.

## Account And Workspace Model

CCM must support separate accounts/workspaces.

### Required account types

- **VA clinic account:** Tina's VA/clinic workflow. This account must be isolated from all commercial, test, or other doctor-office accounts. It must not share data with external labs unless an explicit owner/legal/compliance gate approves that route.
- **Doctor office account:** a private practice, group practice, or clinic that uses CCM to send/track lab cases.
- **Dental lab account:** a lab using CaseProof Dental to receive, review, produce, and report cases.
- **Platform/admin account:** support/admin surfaces, if ever added, must be least-privilege and metadata-first.

### Isolation rules

- No cross-account data access by default.
- A user can belong to multiple organizations, but every request must be scoped to exactly one active organization.
- VA data must never be mixed with commercial doctor-office or lab data.
- Shared cases must be explicitly shared through a clinic-lab connection or case-specific token/link.
- Audit logs must record account, organization, route, actor, and safe action labels without dumping sensitive payloads.

## Universal Lab Routing

A doctor office must be able to send to any lab.

### Route type A: unmanaged lab

For labs that do not use CaseProof Dental:

- clinic creates a case in CCM;
- CCM creates a case packet;
- user can print/download/copy/email the packet;
- status is tracked manually by the clinic;
- late-case follow-up remains office-side;
- optional no-login response link can allow the lab to acknowledge, promise return, or request missing information if owner-approved.

### Route type B: CaseProof lab

For labs using CaseProof Dental:

- clinic creates/sends case in CCM;
- lab receives structured case in CaseProof Dental;
- lab reviews requirements;
- lab can accept, place on missing-info hold, return status updates, or request clarification;
- missing-info requests appear back in CCM;
- lab return/remake/rework status appears back in CCM;
- dentist/practice scorecards can be generated from shared data.

### Route type C: local/in-house lab

For in-house lab work:

- CCM remains the primary module;
- CaseProof-style review/checklist concepts can still apply;
- no external lab sharing is required.

## AI-Assisted Case Packet Review

This is a major platform differentiator.

The AI feature should answer operational completeness questions such as:

- Is the case slip/Rx visible and readable?
- Does the image/file set appear to include the expected items for this case type?
- Are tooth number, material/product, shade, provider, lab, and requested return present?
- For a crown/bridge/implant case, are the required photos/files/physical components represented?
- Does the packet photo appear to contain a model, impression, bite, opposing, shade tab/photo, implant part, scan paperwork, or other expected object category?
- On receive, does the returned packet appear to match the expected case and include the expected returned parts?

The AI feature must **not** claim to diagnose, treatment plan, judge clinical acceptability, or make final autonomous decisions.

The initial AI model should produce:

- observations;
- confidence scores;
- requirement match suggestions;
- missing/unclear flags;
- human-review prompts;
- an auditable human decision: approved, corrected, waived, or held.

## Core Jobs To Be Done

1. **Quick case capture.** Logging must be faster than paper cleanup, memory recall, or spreadsheet tracking.
2. **Universal lab send.** A clinic can send to any lab, whether or not that lab uses CaseProof.
3. **CaseProof lab exchange.** If the lab uses CaseProof, routing, status, missing-info requests, and acceptance become structured and automatic.
4. **Account isolation.** VA, doctor-office, lab, and test accounts remain separate, scoped, and safe.
5. **Case packet completeness.** Required information is visible before a case leaves the office or enters production.
6. **AI-assisted packet review.** AI helps identify missing/unclear case evidence from photos/files, but human review stays in control.
7. **Receive/rework/remake loop.** Returned cases, rework, and remakes are tracked with reason, responsibility category, and follow-up.
8. **Doctor and lab reporting.** Doctors, office leaders, and labs can see late cases, missing information, rework/remake patterns, and improvement opportunities.
9. **Web/iOS capability parity.** Web remains the cross-platform fallback and future primary surface, while iPhone stays valuable for fast capture and device-native workflows.
10. **Security by default.** PHI, credentials, photos, OCR dumps, logs, exports, and AI payloads are sensitive by default.

## Goal Loops

### Autonomous Completion Loop

- **Goal:** Keep implementation agents moving through this vision until every goal is complete or hard-blocked.
- **Loop:** Read vision -> read roadmap/status -> choose smallest safe slice -> implement -> test -> commit/push -> update handoff/status -> repeat.
- **Can say no:** branch drift, failed tests, unclear owner decision, PHI/compliance block, unsafe data sharing, missing account isolation, or no safe next slice.

### Account Isolation Loop

- **Goal:** Every case and user action is scoped to the correct organization/account.
- **Loop:** choose organization -> authorize role/membership -> query only scoped records -> audit safe action -> verify no cross-account leakage.
- **Can say no:** missing organization ID, ambiguous active account, VA/commercial mixing, unscoped backend route, unscoped local cache, or tests missing cross-tenant denial cases.

### Universal Lab Send Loop

- **Goal:** Send a case to any lab without forcing every lab to adopt CaseProof.
- **Loop:** choose lab -> identify route type -> build packet -> validate packet -> user confirms send/export -> record delivery method -> track status.
- **Can say no:** missing required fields, no safe delivery method, PHI policy not approved, unreviewed automatic email, unsupported attachments, or missing audit.

### CaseProof Lab Exchange Loop

- **Goal:** Make CaseProof-to-CaseProof routing seamless and structured.
- **Loop:** create case packet in CCM -> submit to CaseProof lab -> lab accepts or holds -> office responds -> status syncs -> return/remake closes loop.
- **Can say no:** no clinic-lab connection, stale sync version, unresolved conflict, lab not authorized, missing requirement policy, or feature flag disabled.

### AI Case Packet Review Loop

- **Goal:** Help staff catch missing/unclear case information before shipping, sending, receiving, or production.
- **Loop:** requirements generated -> photo/file evidence added -> AI observes evidence -> deterministic checklist compares expected vs observed -> human approves/corrects/waives -> audit records safe result.
- **Can say no:** AI confidence too low, unsupported case type, missing human confirmation, raw payload logging, unapproved PHI storage, or no test fixture coverage.

### Receive / Rework / Remake Loop

- **Goal:** Returned cases and remakes become accountable, not vague.
- **Loop:** scan/select case -> receive -> compare expected vs actual -> close/rework/remake -> classify reason -> notify/report -> improve future requirements.
- **Can say no:** wrong case, missing returned part, unresolved remake category, unreviewed AI conclusion, or no audit trail.

### Mobile Web Parity Loop

- **Goal:** The web app remains the reliable phone-browser fallback for owner-approved workflows.
- **Loop:** pick workflow -> define web data/safety contract -> build responsive flow -> test desktop/mobile -> prove phone-browser where owner-approved -> document gaps.
- **Can say no:** missing mobile proof, unsupported browser API, unsafe PHI handling, offline gap, weak auth, or missing parity checklist.

### Production PHI Loop

- **Goal:** Prevent prototype/rehearsal systems from being mistaken for PHI production.
- **Loop:** preflight -> smoke -> restore proof -> log review -> owner evidence review -> PHI gate -> owner GO -> limited pilot.
- **Can say no:** missing BAA/vendor posture, unclear rollback owner, unscoped data, unsafe AI payload storage, unapproved feature flag, or real-PHI entry before explicit owner GO.

## Non-Goals

- Do not turn CaseProof into an open dental marketplace before lab routing works for existing relationships.
- Do not make AI diagnostic, clinical, or autonomous.
- Do not force every lab to create an account before CCM is useful.
- Do not co-mingle VA data with other doctor-office, lab, demo, or commercial accounts.
- Do not replace official VA scheduling or appointment systems.
- Do not make a giant shared spreadsheet the source of truth.
- Do not enable real-PHI sync, public submission links, automatic email sending, attachment storage, AI review, or production data exchange without explicit gates.
- Do not log secrets, bearer tokens, JWTs, credentialed URLs, raw payloads, raw AI responses, OCR dumps, screenshots with sensitive data, real patient identifiers, or case photos.
- Do not refactor the existing iOS `CDLCaseLog` runtime recklessly; add adapters/contracts first.

## Product Principles

1. **Any lab, seamless when possible.** CCM must work with unmanaged labs and become automatic when labs use CaseProof.
2. **Clinic and lab views are different modules, not different truths.** A shared case-exchange layer powers both.
3. **Human-reviewed AI.** AI observes and suggests; staff approve, correct, waive, or hold.
4. **Account isolation is a product feature.** VA and commercial data separation is non-negotiable.
5. **Fast beats fancy.** The best UI gets the technician or assistant back to work.
6. **Count first, details only when needed.** Especially for imports, reports, AI review, and admin tools.
7. **Feature flags are safety tools.** Risky paths start disabled and stay gated until evidence says otherwise.
8. **Audit without oversharing.** Record action metadata, not sensitive payloads.
9. **Official systems stay official.** CCM augments scheduling and clinical workflows; it does not pretend to replace the official source of truth.
10. **Every loop needs pushback.** Tests, role gates, conflict handling, validation, and preflights prevent product drift.

## Current Priority Themes

1. **Document and protect the CaseProof platform direction.** Update `VISION.md`, `MASTER_GOAL_PROMPT.md`, and docs so agents stop optimizing only for CDL parity and start building toward account-isolated universal lab routing.
2. **Keep current CCM web/iPhone parity moving.** Do not break existing clinic workflows while adding platform contracts.
3. **Add account/organization isolation before external lab routing.** VA account separation and separate doctor/lab accounts are foundational.
4. **Design universal lab routing contract-first.** Start with docs, validation, and disabled routes before runtime changes.
5. **Build rule-based case-packet requirements before AI automation.** AI should sit on top of deterministic requirements.
6. **Add AI case-packet review as an upgrade only after evidence/storage/audit contracts exist.** Start with synthetic examples and human confirmation.
7. **Keep production PHI and AI review behind explicit owner gates.**

## Success Metrics

- A clinic can track cases for multiple labs without side-channel status chaos.
- A clinic can send a case packet to an unmanaged lab without losing the case in CCM.
- A CaseProof lab can accept/hold/request info on a structured case without duplicate entry.
- VA data remains isolated from all other accounts and routes.
- Required-info gaps are visible before send/acceptance.
- AI review catches obvious missing/unclear case-packet items with human confirmation and low false-confidence behavior.
- Doctor/lab scorecards identify repeated missing-info and remake/rework patterns.
- Median case logging and sending time decreases.
- Fewer cases depend on memory, handwritten cards, screenshots, or text/email side channels.
- Every owner-approved iOS workflow has a web parity status.
- Real PHI use begins only after owner GO and recorded production-safety evidence.

## Definition Of Done

A CaseProof/CCM change is done when it is useful, safe, and durable:

- It improves a real clinic/lab loop.
- It respects active account/organization scope.
- It does not add unnecessary PHI exposure.
- It has the smallest practical scope.
- It ships behind flags when risky.
- It includes tests, docs, gates, or validation appropriate to the risk.
- It updates the roadmap/status and handoff when it changes current state or next steps.
- It names the next unmet vision goal so Codex continues looping instead of stopping after one commit.
- For user-facing workflows, it states whether web, iOS, and phone-browser parity are complete, partial, blocked, or intentionally out of scope.
- It can be explained clearly to Tina, a doctor, a scheduler, a technician, a lab owner, and the next implementation agent.
