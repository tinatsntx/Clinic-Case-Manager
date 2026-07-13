# CaseProof In-App Guidance And AI Help Plan

Generated: 2026-07-07

## Purpose

CaseProof needs in-app guidance before it needs AI help. Trial users should understand the product, setup state, demo workflow, and safety boundaries from visible UI and docs-backed help, without Tina manually explaining every screen.

This plan is docs-only. It enables no AI runtime, no clinical behavior, no production behavior, no PHI use, no sending, no uploads/storage, no public links, no automatic email, no real lab exchange, and no VA/external data sharing.

## Static Help First

Before any AI help assistant exists, CaseProof should provide static guidance:

- A synthetic trial packet workbench with transient status filters, an owner-facing trial-workspace entry draft lifecycle, and a five-checkpoint guided demo. The workspace draft must use only fixed immutable presets, show not-created/not-provisioned boundaries, hand the matching snapshot into the guided run, and reset cleanly. An explicitly gated development build may save only the preset pointer, save time, and nullable bounded guided-step index; it must never save answers, notes, decisions, identity, or runtime actions.
- A prominent first-visit Start/Continue cue before the long module content that shows the synthetic preset, progress posture, data boundary, storage posture, and one next action from existing state. Start must prepare without automatically saving, saved actions must resume the exact packet/checkpoint, and active actions must restore review focus.
- An explicit final-checkpoint handoff that activates the Review stage, focuses the existing Trial Readout, and explains the derived packet/checkpoint posture without saving completion, answers, notes, readout state, decisions, or approval.
- A guided Start / Demo / Review / Staging / Status navigator for the visible module.
- Getting Started / Setup Checklist.
- Module overview explaining what CaseProof does.
- Demo workflow guidance.
- Synthetic demo journey guidance.
- Trial report-back checklist guidance.
- Trial readiness questions guidance.
- Case packet evidence preview guidance.
- Missing-info interpretation guidance.
- External exchange draft blocker guidance.
- Trial demo route-map guidance.
- Trial milestone-map guidance.
- Trial runway summary guidance.
- Trial workspace setup snapshot guidance.
- Lab invite readiness guidance.
- Lab onboarding flow guidance.
- Setup checklist guide guidance.
- Trial help center topics, quick answers, and AI-help boundaries.
- Trial readout / progress snapshot guidance.
- Trial decision brief guidance.
- Controlled staging scope brief guidance.
- Controlled staging demo readiness guidance.
- Trial outcome brief guidance.
- Trial setup handoff guidance.
- Controlled staging prerequisites guidance.
- Staging and pilot review guidance.
- Account and lab setup guidance.
- Missing-info and case-packet guidance.
- External-exchange draft/gate guidance.
- Production pilot readiness guidance.
- Clear disabled-state explanations.
- Next safe action.

Static help should be available inside the CaseProof module and may link to docs or render concise docs-backed copy. It should avoid giant marketing text; the goal is operational guidance.

## Current Module Guidance Surface

Current final-checkpoint guidance update: the fifth guided synthetic review checkpoint now shows `Open Trial Readout`. The action selects Review and moves keyboard focus to the existing readout. A compact destination summary derives current, saved, setup-ready, or not-started posture from existing state, labels the readout `Derived only`, labels the decision `Not saved`, and creates no completion, approval, route, send, staging, pilot, storage, or backend state. The next cohesive guidance milestone is a direct Trial Readout-to-Trial Report-Back Checklist continuation with no saved response or runtime behavior.

Current selected-case guidance update: `Review packet evidence` carries the selected actor-scoped synthetic summary into the existing Case Packets destination. Case Packets, Missing Info, External Exchange Drafts, and Trial Readout then explain the same selected scenario using only minimized bounded synthetic labels. Changing selection updates the full review chain; invalid scope shows no fallback case detail. This is navigation and derived guidance only, with no new route, persistence, identifier, write, send, upload, exchange, AI, production, or PHI behavior.

Current first-visit guidance update: `CaseProof demo start` now appears directly after the module header. It presents Not started, setup ready, saved ready, saved checkpoint, saved final checkpoint, and active guided-review states without adding a new state model. The cue reuses the immutable presets, in-memory workspace preview, strict v2 pointer, and existing focus-safe handlers; it does not call storage or network code directly. Production remains session-only even when the build flag is requested. The next cohesive guidance milestone is a read-only handoff from the final guided checkpoint to the existing Trial Readout/report-back path without storing completion, answers, notes, decisions, or approvals.

Current continue-demo guidance update: when the strict development-only web flag is enabled, the Synthetic Trial Workbench may save one browser-local v2 pointer containing only schema version, a fixed allowlisted synthetic packet label, save time, and a nullable bounded guided-step index. Valid v1 pointers migrate to ready-to-begin without invented progress. The visible draft is always reconstructed from docs-aligned immutable demo data. The module explains ready to begin, continue after reload, final checkpoint review, restart, preset changed, invalid discarded, storage unavailable, and production-disabled posture. References below to no persisted state mean no backend, identity, invite, checklist answer, review note, decision, approval, routing, sending, or protected state is saved; no AI help or case-review runtime is involved.

The current CaseProof module begins with a selectable, demo-only `Synthetic Trial Workbench` and a guided Start / Demo / Review / Staging / Status navigator. The workbench uses three immutable synthetic packets as fixed entry presets. Tina can prepare a deeply frozen workspace-entry preview, inspect reviewer, invite, provisioning, staging, synthetic-data, not-saved, checklist, and next-action posture, begin or continue the matching five-checkpoint guided demo, restart at step one, or reset with focus restored. Packet/filter changes invalidate mismatched in-memory state and cannot inherit another preset's saved pointer. No workspace, account, membership, invite, delivery, backend, answer, note, or decision state is created. The module also includes a read-only Trial Lab Start Here section, Trial Demo Route Map, Trial Milestone Map with Milestone Path / Milestone Boundaries lanes, Trial Runway Summary with Review Runway / Runway Boundaries lanes, Trial Workspace Setup Snapshot with Workspace Snapshot / Closed Boundaries lanes, Lab Invite Readiness with Invite Readiness / Closed Invite Actions lanes, Lab Onboarding Flow with Onboarding Path / Closed Onboarding Actions lanes, Setup Checklist Guide with Checklist Path / Closed Checklist State lanes, Getting Started checklist, Static Help section, Trial Help Center with Help Topics / Quick Answers / AI Help Boundaries lanes, Trial Onboarding Path, Trial Gate Checklist, Trial Execution State section, Trial Evaluation section, Trial Evaluation Scorecard section with Evaluation Signals / Scorecard Boundaries lanes, Trial Review Worksheet section with Review Worksheet / Worksheet Boundaries lanes, Self-Guided Review section, Review-To-Readout Handoff section with Handoff Steps / Closed Handoff Actions lanes, Trial Readout section, Trial Decision Brief section, Controlled Staging Scope Brief section, Controlled Staging Readiness section, Controlled Staging Demo Readiness section with Demo Readiness / Demo Boundaries lanes, Controlled Staging Demo Review section with Demo Review Packet / Review Boundaries lanes, Production Pilot Path section, Pilot Evidence Checklist section, Production Pilot Gate Review section with Gate Review Packet / Launch Boundaries lanes, Pilot Gate Next Action section with Next Action Packet / Closed Runtime Actions lanes, Trial Outcome Brief section, Trial Setup Handoff / Handoff Boundaries surface, Controlled Staging Prerequisites surface with Owner Setup Evidence / Prerequisite Boundaries lanes, Staging And Pilot Review surface with Review Inputs / Pilot Prerequisites lanes, Guided Onboarding section, passive Demo Walkthrough / Demo Guardrails lane, Synthetic Demo Journey / Journey Boundaries surface, Trial Report-Back Checklist / Report-Back Boundaries surface, Trial Readiness Questions / Question Boundaries surface, Case Packet Evidence Preview / Evidence Boundaries surface, Missing Info Interpretation / Interpretation Boundaries surface, and External Exchange Draft Blockers / Exchange Draft Interpretation surface. These surfaces explain safe demo use, synthetic packet readiness, first-visit sequence, the one-page synthetic demo route, the one-screen milestone path from first visit to demo review, owner-held staging rehearsal, and closed pilot gate, the bridge from demo review to owner-held staging and pilot gates, the future lab trial workspace shell, future trial invite purpose, owner-held recipient review, guided workspace landing, synthetic demo invite boundary, not-sent invite delivery, not-provisioned account changes, not-saved trial state, closed invite runtime path, owner-held onboarding handoff, first landing, guided demo review, report-back path, inactive delivery channel, not-created workspace, bounded local checkpoint state, closed data/runtime path, checklist scan order, trial-user self-serve view, visible evidence to compare, owner follow-up, not-saved checklist state, closed setup actions, synthetic-only data scope, static-help runtime off posture, help topics, quick answers, AI-help boundaries, minimized lab/account posture, missing-info review, missing-info interpretation, generated packet facts, requirement proof, timeline proof, human-review cues, packet evidence boundaries, route blockers, exchange draft blocker reasons, next setup action, closed trial execution state, lab-facing evaluation criteria, passive evaluation scorecard signals and boundaries, passive review worksheet checks and boundaries, self-guided review prompts, review-to-readout handoff cues, trial readout progress, owner decision-boundary interpretation, controlled staging scope, controlled staging readiness gates, controlled staging demo rehearsal boundaries, controlled staging demo review boundaries, closed production pilot path gates, pilot evidence handoff boundaries, production pilot gate boundaries, pilot gate next-action boundaries, final trial outcome posture, trial setup handoff boundaries, controlled staging prerequisite boundaries, staging/pilot review boundaries, the fake clinic-to-lab journey, what a lab should report back after the demo, what questions a lab and owner should resolve before staging, closed invite/workspace/live-data/pilot actions, and demo-only guardrails before any AI help runtime exists.

They are guidance and review only. They do not create accounts, start staging, deliver invites, save notes, send email, upload/store files, issue public links, exchange with labs, call AI, turn on production flags, switch accounts, grant owner GO, start a pilot, enter PHI, or process PHI.

The Trial Demo Route Map is static route guidance only. It may describe route posture, draft blockers, closed gates, and evaluation outcomes, but it must not become operational routing, delivery, exchange, saved review state, or an approval path.

The Trial Milestone Map is static milestone guidance only. It may summarize first visit, demo review, owner-held staging rehearsal, closed pilot gate, demo-only workspace posture, unavailable runtime actions, not-saved decisions, and synthetic-only data scope, but it must not become saved decisions, saved notes, saved review state, approval, invite delivery, workspace/account provisioning, account switching, staging requests, staging execution, pilot requests, pilot execution, routing, delivery, exchange, support/chat, production enablement, AI runtime, PHI entry, or any real-case workflow.

The Trial Runway Summary is static runway guidance only. It may summarize what a lab can review now, which steps remain owner-held, why staging readiness is prerequisite-only, why pilot gates stay closed, and why runtime actions, decision state, production path, and data scope remain bounded, but it must not become saved decision state, signoff, checklist state, staging request, pilot decision, route execution, support/chat, staging start, pilot start, production enablement, or any real-case workflow.

The Trial Evaluation Scorecard is static review guidance only. It may compare workflow clarity, packet evidence, route blockers, owner follow-up, not-saved score state, unavailable runtime path, synthetic-only data scope, and AI-off posture before self-guided review, but it must not become saved scoring, captured answers, notes, acceptance, approval, signoff, go/no-go state, routing, staging/pilot execution, invite delivery, workspace/account provisioning, support/chat, AI runtime, production enablement, or any real-case workflow.

The Trial Review Worksheet is static review guidance only. It may frame followability, generated packet evidence, route blockers, and owner-handoff questions before self-guided review, but it must not become saved answers, scores, notes, comments, decisions, signoff, approval, go/no-go state, invite/workspace/account provisioning, routing, sending, exchange, staging/pilot execution, support/chat, AI runtime, production enablement, or any real-case workflow.

The Review-To-Readout Handoff is static bridge guidance only. It may translate self-guided review into synthetic proof, blocker translation, and owner follow-up cues before the Trial Readout, but it must not become saved readouts, captured answers, notes, checklist state, decisions, signoff, approval, go/no-go state, runtime transitions, invite/workspace/account provisioning, routing, sending, exchange, staging/pilot execution, support/chat, AI runtime, production enablement, or any real-case workflow.

The Trial Workspace Setup Snapshot is static workspace-shell guidance only. It may show lab profile need, owner-held trial contact posture, synthetic demo scope, setup handoff visibility, not-created workspace provisioning, not-saved setup state, unavailable runtime path, and closed production boundary, but it must not become saved setup state, checklist state, invite delivery, workspace/account provisioning, account switching, support/chat, routing, delivery, exchange, staging start, pilot start, production enablement, or any real-case workflow.

The Lab Invite Readiness section is static trial-lab invite/onboarding readiness guidance only. It may show future invite purpose, owner-held recipient review, guided workspace landing, synthetic demo boundary, not-sent invite delivery, not-provisioned account changes, not-saved trial state, and closed runtime path, but it must not become invite delivery, account provisioning, saved setup state, saved checklist state, saved trial state, account switching, support/chat, routing, delivery, exchange, staging start, pilot start, production enablement, or any real-case workflow.

The Lab Onboarding Flow section is static trial-lab onboarding guidance only. It may show owner-held handoff, first landing, guided demo review, report-back path, inactive delivery channel, not-created workspace, not-saved progress state, and closed data/runtime path, but it must not become invite delivery, workspace/account provisioning, saved onboarding state, saved checklist state, saved trial state, account switching, support/chat, routing, delivery, exchange, staging start, pilot start, production enablement, AI runtime, or any real-case workflow.

The Setup Checklist Guide section is static checklist guidance only. It may show checklist scan order, trial-user self-serve view, visible evidence to compare, owner follow-up, not-saved checklist state, closed setup actions, synthetic-only data scope, and static-help runtime off posture, but it must not become checklist persistence, saved setup state, invite delivery, workspace/account provisioning, account switching, support/chat, routing, delivery, exchange, staging start, pilot start, production enablement, AI runtime, or any real-case workflow.

The Synthetic Demo Journey is static workflow guidance only. It may describe the synthetic clinic, synthetic lab, demo packet, missing-info draft, exchange draft, human review, and next safe action, but it must not become saved state, account creation, lab connection, invite delivery, route execution, approval, notes, support/chat, staging start, pilot start, or any real-case workflow.

The Trial Report-Back Checklist is static trial guidance only. It may tell a lab what to report about workflow clarity, packet evidence, missing-info clarity, route blockers, owner follow-up, and data boundaries after the synthetic journey, but it must not save notes, acceptance, decisions, checklist state, staging requests, routing, delivery, exchange, support/chat, staging start, pilot start, or any real-case workflow.

The Trial Readiness Questions guide is static trial guidance only. It may help a lab and owner ask whether the story is followable, which setup gaps remain, whether controlled staging is worth scoping, and what must stay closed after report-back, but it must not capture answers, save notes, acceptance, approvals, checklist state, staging requests, routing, delivery, exchange, support/chat, staging start, pilot start, or any real-case workflow.

The Case Packet Evidence Preview is static packet guidance only. It may show generated packet facts, requirement proof, timeline proof, human-review cues, synthetic-only evidence source, not-granted approval, unavailable runtime path, and closed storage/sending boundaries, but it must not save review state, approve a packet, create a route, stage a case, deliver a packet, exchange with a lab, store files, download packets, call AI, or support any real-case workflow.

The Missing Info Interpretation surface is static missing-info guidance only. It may show the open missing-info cue, review focus, human-review ownership, packet impact, draft-only request state, unavailable delivery, not-saved decision state, and synthetic-only data scope, but it must not save requests, notes, messages, tasks, approvals, packet changes, routes, staging requests, delivery state, AI calls, or any real-case workflow.

The External Exchange Draft Blockers surface is static exchange-blocker guidance only. It may explain dispatch blockers, persistence blockers, sharing blockers, protected-data blockers, blocked route counts, route-choice review focus, human review, preview-only packet impact, draft-only state, unavailable delivery, not-saved decision state, and synthetic-only data scope, but it must not become routing, delivery, exchange, saved draft state, approval, support/chat, staging start, pilot start, or any real-case workflow.

The Trial Help Center is static guidance only. It may answer first-visit product questions, provide Quick Answers for what CaseProof is, what can be inspected, what stays outside the app, and where to learn more, and describe future AI-help boundaries, but it must not become chat, saved questions, support ticketing, clinical guidance, diagnostic interpretation, real-case guidance, AI runtime, routing, delivery, exchange, saved review state, or approval.

The Trial Readout is a passive progress snapshot only. It may receive keyboard focus from the final guided checkpoint and summarize the derived packet/checkpoint posture, demo review status, generated synthetic proof posture, route blockers, closed gates, and owner follow-up, but it must not become saved completion, saved review state, approval, operational routing, delivery, exchange, support/chat, notes, staging start, pilot start, or any real-case workflow.

The Trial Decision Brief is passive owner guidance only. It may explain demo followability, synthetic evidence posture, route blockers, closed gates, human-owned decision boundaries, not-saved decision state, scope-only next steps, and blocked runtime outcomes, but it must not become saved go/no-go state, approval, routing, delivery, exchange, notes, checklist state, staging request, support/chat, staging start, pilot start, or any real-case workflow.

The Controlled Staging Scope Brief is passive staging-scope guidance only. It may explain the staging scope question, synthetic demo candidate evidence, future workspace need, owner-held evidence record, unavailable runtime actions, AI/PHI off posture, and separate pilot gates, but it must not become saved staging state, approval, routing, delivery, exchange, notes, checklist state, staging request, execution window, support/chat, staging start, pilot start, or any real-case workflow.

The Controlled Staging Demo Readiness section is passive rehearsal guidance only. It may explain the synthetic evidence bundle, readiness question, outside-app follow-up packet, staging execution boundary, unavailable runtime path, synthetic-only data boundary, and separate pilot boundary, but it must not become saved notes, saved review state, approval, staging request, staging schedule, staging execution, routing, delivery, exchange, invite/workspace provisioning, account switching, support/chat, pilot start, production enablement, AI runtime, PHI entry, or any real-case workflow.

The Controlled Staging Demo Review section is passive review guidance only. It may explain the owner-held review packet, lab feedback, support rehearsal, later pilot question, saved-finding boundary, unavailable execution path, synthetic-only data scope, and AI/clinical-off posture, but it must not become saved findings, saved notes, saved review state, signoff, approval, staging request, staging execution, pilot execution, routing, delivery, exchange, invite/workspace provisioning, account switching, support/chat, production enablement, AI runtime, PHI entry, or any real-case workflow.

The Production Pilot Gate Review section is passive gate guidance only. It may explain staging review, pilot-candidate posture, production packet needs, support plan, gate decision boundary, closed PHI entry, runtime switch, and pilot launch boundary, but it must not become saved decisions, saved notes, saved review state, signoff, approval, pilot nomination, case selection, staging request, staging execution, pilot execution, routing, delivery, exchange, invite/workspace provisioning, account switching, support/chat, production enablement, AI runtime, PHI entry, or any real-case workflow.

The Pilot Gate Next Action section is passive next-action guidance only. It may explain the owner packet to prepare outside the app, missing proof to name, lab follow-up posture, closed pilot posture, saved-next-step absence, unavailable pilot request path, off runtime state, and synthetic-only data scope, but it must not become saved next steps, saved notes, checklist state, owner signoff, go/no-go decisions, pilot requests, tickets, scheduling, approval buttons, pilot nomination, case selection, staging requests, staging execution, pilot execution, routing, delivery, exchange, invite/workspace provisioning, account switching, support/chat, production enablement, AI runtime, PHI entry, or any real-case workflow.

The Trial Outcome Brief is passive outcome guidance only. It may summarize what the synthetic trial demonstrates, what owner review remains, synthetic evidence posture, defined-only staging path, and still-blocked approval/runtime/production/AI-clinical outcomes, but it must not become saved approval, go/no-go state, trial acceptance, staging signoff, routing, delivery, exchange, notes, checklist state, support/chat, staging start, pilot start, or any real-case workflow.

The Trial Setup Handoff surface is static setup-handoff guidance only. It may explain handoff summary, owner-held evidence, lab trial question, next owner action, workspace/exchange/decision/data boundaries, and what stays outside the app, but it must not become saved notes, signoff, checklist state, invite/workspace provisioning, account switching, routing, delivery, exchange, support/chat, staging start, pilot start, or any real-case workflow.

The Controlled Staging Prerequisites surface is static prerequisite guidance only. It may explain owner-held evidence, outside-app scope notes, minimized setup proof, owner questions, not-saved staging decisions, not-provisioned workspace prerequisites, closed safety prerequisites, and unavailable runtime prerequisites, but it must not become saved notes, signoff, checklist state, staging request, staging execution, invite/workspace provisioning, account switching, routing, delivery, exchange, support/chat, pilot start, or any real-case workflow.

The Staging And Pilot Review surface is static owner-review guidance only. It may explain review packet inputs, owner-owned staging review, visible setup gaps, not-authorized pilot questions, closed PHI gate, production flag off, unavailable operational route, and not-saved pilot decisions, but it must not become saved notes, signoff, checklist state, staging request, staging execution, invite/workspace provisioning, account switching, routing, delivery, exchange, support/chat, pilot start, production enablement, PHI entry, or any real-case workflow.

## Future AI Help Assistant Boundary

AI help is separate from AI case-packet review.

A future AI help assistant may answer only from:

- CaseProof docs;
- workflow guidance;
- setup checklist text;
- product boundaries;
- safe synthetic demo explanations;
- controlled staging and production pilot requirements.

It must refuse or redirect:

- clinical or diagnostic questions;
- treatment-planning questions;
- patient-specific questions;
- real-case interpretation;
- VA or external data-sharing questions;
- PHI handling outside approved production gates;
- requests to send, upload, store, or exchange real case data;
- requests to approve a case automatically.

## AI Case-Packet Review Boundary

AI case-packet review remains a future, gated capability.

It must stay:

- human-reviewed;
- non-diagnostic;
- non-treatment-planning;
- deterministic-checklist-adjacent;
- synthetic-first;
- disabled by default;
- not automatic approval;
- unavailable for real cases until storage, audit, retention, vendor, PHI, and owner-go gates are satisfied.

## In-App Guidance Requirements

The CaseProof module should eventually answer:

- What can I safely try now?
- What is synthetic?
- What is disabled?
- What setup is missing?
- What is the next safe action?
- What is required for a trial lab workspace?
- What lab profile, contact, demo-scope, setup-handoff, and closed-boundary facts are visible before any workspace is provisioned?
- Which invite purpose, recipient-review, workspace-landing, demo-boundary, invite-delivery, account-change, trial-state, and runtime-path facts are visible before any lab invite is delivered?
- Which owner-handoff, first-landing, demo-review, report-back, delivery-channel, workspace-creation, progress-state, and data/runtime facts are visible before onboarding actions are enabled?
- Which checklist path, trial-user view, evidence, owner follow-up, checklist-state, setup-action, data-scope, and help-runtime facts are visible before any checklist state is saved?
- What is required for controlled staging?
- What is required for a production pilot?
- How do I scan the synthetic clinic-to-lab route without starting runtime routing?
- What does the synthetic clinic-to-lab journey prove, and what stays parked?
- What should a trial lab report back after reviewing the synthetic journey?
- What readiness questions should a lab and owner resolve after report-back?
- What generated packet evidence is visible, and why is it not approval to send?
- What missing-info cue is open, why does it matter, and what human-owned next action remains outside the app?
- Which external-exchange draft blockers are still closed, and why does that not approve routing or delivery?
- What did the synthetic demo show, and what remains closed before staging?
- How should a trial lab carry scorecard signals into self-guided review without saving answers?
- What decision can an owner make next, and what is not saved?
- What scope evidence would be needed before staging, and what is still excluded?
- What would a controlled staging demo inspect, and what remains outside the app before it can be scoped?
- What should Tina or a lab owner do next after review, and what remains outside the app?
- Which controlled staging prerequisites remain owner-held, missing, closed, or unavailable?
- Which staging review and production pilot prerequisites are visible, closed, owner-held, or unavailable?
- Where can I get static help before any AI assistant exists?
- Which quick answers explain what CaseProof is, what can be inspected, what stays outside the app, and where to learn more?
- What will future AI help refuse?
- Where do I learn more without asking Tina?

## Guardrails

In-app guidance must not become a hidden write path or support surface for risky runtime behavior. Help copy, quick-answer copy, static panels, trial workspace setup snapshots, lab invite readiness guidance, lab onboarding flow guidance, setup checklist guide guidance, missing-info interpretation, external-exchange draft blocker interpretation, trial review worksheets, trial setup handoff guidance, pilot gate next-action guidance, controlled staging demo readiness guidance, controlled staging demo review guidance, controlled staging prerequisite guidance, staging/pilot review guidance, report-back checklists, readiness questions, scope briefs, and future AI help planning must not enable PHI, production flags, sending, upload/storage, public links, automatic email, real lab exchange, AI runtime on real cases, staging execution, pilot execution, saved answers, saved findings, saved notes, saved requests, saved drafts, saved approvals, saved signoff, invite delivery, account provisioning, account switching, or VA/external data sharing.
