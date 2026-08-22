# CaseProof Onboarding And Trial Readiness

Generated: 2026-07-07
Updated: 2026-08-22

## Current Milestone

The Dental Evidence Intelligence Trial now includes an admin-facilitated four-packet observation path. After four packets, 20 fixed image checks, and six fixed comprehension checks, an authenticated owner must attest the selected fixed context before saving one minimized aggregate receipt. The receipt is explicitly owner-attested and not server-verified; it proves neither tester identity, workflow completion, outside-lab validation, approval, production readiness, nor M1 graduation. Per-item answers remain browser-only, and no identity, notes, free text, images, packet decisions, or AI output persists. See `docs/caseproof-facilitated-vision-observation.md`.

## Published Prior Milestone: Guided Handoff Inspection

The Internal Synthetic Test now requires Guided Handoff Inspection. After Review is `15/15`, the accepted tester must open External Exchange Drafts before each existing Prepare or Record rehearsal transition can be recorded. Widget-only clicks cannot finish the Review-stage handoff gate. Inspection is session-only and packet-scoped and reuses the current handoff write. Regular Trial is unchanged. See `docs/caseproof-synthetic-handoff-inspection.md`.

This makes the Review-stage handoff gate a real inspection exercise without claiming identity, independent human completion, outside-lab validation, approval, production readiness, or PHI authority.

Published at feature commit `95300d22b628cb09b875e22270f18a449e1ac8bc` with Trial Home settle repair `cf7aac2849c49a014c769e072d27e578c142d7ee`; exact-SHA Web Sync CI run `31982842963` passed all four jobs.

## Published Prior Milestone: Guided Review Inspection

The Internal Synthetic Test now requires Guided Review Inspection. The accepted tester must open each matching existing Review surface before the existing packet-review checkbox can be recorded. Box-only clicks cannot finish Review. Inspection is session-only and packet-scoped and reuses the current review write. Regular Trial is unchanged. Published resolution and production-hold still gate route and human-ownership. See `docs/caseproof-synthetic-review-inspection.md`.

This makes Review a real inspection exercise without claiming identity, independent human completion, outside-lab validation, approval, production readiness, or PHI authority.

Published at feature commit `5f2a5aaee8d5baf92295545596b507aaca207a76` with inspect-on-open repair `4121c773c67586f5ba413e9532be648f4219cab6` and browser-smoke locator repair `4ccbec7730ddae69db34a035657be6d41ba3a51d`; exact-SHA Web Sync CI run `31980748263` passed all four jobs.

## Published Prior Milestone: Guided Setup Inspection

The Internal Synthetic Test now requires Guided Setup Inspection. The accepted tester must open each matching existing Setup surface before the existing onboarding checkbox can be recorded. Box-only clicks cannot reach `4/4`. Inspection is session-only and reuses the current onboarding write. See `docs/caseproof-synthetic-setup-inspection.md`.

This makes Setup a real inspection exercise without claiming identity, independent human completion, outside-lab validation, approval, production readiness, or PHI authority. Verify tester access was inspected and not built.

Published at feature commit `0103e52486f59d4de929d31fb3e99cceac486788` with CI-gate repair `85c1cc60bd9b3ce2341bddd716426c7724c7d26d` and Trial Home smoke repair `f5d1b831aba42bad71e33a3d10e3ecec19a90b4b`; exact-SHA Web Sync CI run `31967551596` passed all four jobs.

## Published Prior Milestone

The Internal Synthetic Test now gives the accepted tester a visible missing-information resolution exercise inside Review. After the first three canonical checkpoints for the exact missing-information packet, the tester records one fixed marker; later Review, handoff, Report-Back, and Readout remain closed until backend truth confirms it. The owner sees only the minimized stage and receives no participant identity or resolution payload. See `docs/caseproof-synthetic-missing-information-resolution.md`.

This makes the trial more usable and behaviorally meaningful without claiming identity, independent human completion, outside-lab validation, clinical correctness, approval, production readiness, or PHI authority. The stored internal actor key is used only for authorization and is not exposed by owner or resolution API projections. Production, PHI, deployment, sending, uploads, public links, real exchange, AI, external sharing, and vendor actions remain closed.

Published at feature commit `bfa87aa8e13d743b2718073e64e2ef4e9f96098e` with browser-proof repair `310b1118d4ffff2efc41ba89e3d1ad6d92fa9bb8`; exact-SHA Web Sync CI run `31822691407` passed all four jobs. Complete local proof remains green across the full backend (`1,712` passed plus `2` intentional skips), web (`766` passed), and docs (`438` passed) suites; builds, zero-vulnerability audits, both Compose validations, real migration/concurrency/API/browser rehearsal, 1440px/390px/320px checks, exact `72`-event rollback/restore, restored smoke, privacy review, and teardown.

## Published Prior Milestone

Trial readiness now includes a fixed owner-only Facilitated Session Context for every new internal observation. The owner selects `unfamiliar_dental_tester_observed` or `assisted_rehearsal`; automation always uses the latter, legacy records remain `not_recorded`, and the bounded follow-up retest inherits the source value. This improves evidence honesty without establishing identity, independent human completion, outside-lab validation, approval, production readiness, or PHI authority. See `docs/caseproof-facilitated-session-context.md`.

The four-case vision workflow uses the same evidence-honesty rule through a separate minimized receipt. After all 20 fixed image outcomes and six fixed comprehension outcomes are selected, only aggregate counts and explicit synthetic/non-validation boundaries may persist. Per-item answers, identity, notes, free text, images, packet decisions, and AI output stay unstored. Owner closeout means only `closed_synthetic_only`. See `docs/caseproof-facilitated-vision-observation.md`.

## Current Mission Evidence

Published Internal Synthetic Test: exact SHA `b5bf46664d6db6b606385ace94944521abce20fe`; Web Sync CI run `31763780891` passed all jobs. The CaseProof home has one obvious preparation entry, and the dedicated route presents one authoritative next action for the owner or tester rather than another passive readiness panel. It reuses the existing manual-code and persisted synthetic workflow, keeps the raw code memory-only, separates owner and tester controls, and exposes only the minimized stage plus the existing bounded fixed-choice result to the owner. The operating contract is `docs/caseproof-internal-synthetic-test.md`. This helps Tina prepare an internal usability session without terminal use; it is not outside-lab validation, independent-human proof, hosted admission, production readiness, or trial completion.

Published hosted-readiness baseline: dormant provider-neutral OIDC admission and restricted-ingress evidence at commit `5fdc354f`, exact-SHA CI run `31765896923`. The current locally verified candidate aligns hosted acceptance with that baseline using a protected short-lived JWT post-login handoff, backend-verified owner/participant separation, and no hosted synthetic role selector. See `docs/web-sync/caseproof-hosted-external-oidc-handoff.md`. A passing local contract is not interactive provider-login proof, a configured trial account, live hosted access, or a completed human trial.

Published atomic active-workspace and hidden-code replacement: commit `13f0c242d2e09b8e09b7360b2ccc5b2f41dc7f9`; exact-SHA Web Sync CI run `29387196680` passed all six jobs. The existing atomic replacement boundaries and evidence remain unchanged. Current locally verified honest-feedback evaluation candidate: all five fixed Report-Back choices must be answered; `unanswered` still blocks evaluation, while `needs_follow_up` remains visible and actionable and does not have to be changed to `clear`. Report-Back is shown as Answered when follow-up remains. Starting evaluation makes its step the authoritative continuation even when a saved recovery marker exists. The owner and read-only viewer see the same bounded feedback. Desktop and 320px production-browser proof covers reload and evaluation, with one Trial Readout finding preserved. This is not a durable participant-completion or outcome fact, approval, staging, or independent-human proof. It adds no API, migration, server persistence, write surface, PHI, or risky runtime. Local evidence currently includes 44 web files / 665 tests, 234 backend files / 2,091 tests, both builds, both Compose configs, exact API smoke, full production browser rehearsal, exact 24-event rollback/restore, and post-restore smoke, privacy-safe log review, and scoped teardown. Independent security/boundary review found no issue; correctness review's one smoke-coverage finding was repaired, the fresh full browser rehearsal passed, and final re-review found no remaining issue. Historical all-clear entries remain historical; this candidate supersedes the all-clear requirement. Exact-SHA Web Sync CI remains the publication gate.

The last explicitly recorded published baseline is prior mission `aca745016f908d3937a16680eb3f0c169cbe2e3a` with exact-SHA CI run `29243531059`. The CURRENT publication candidate adds an internal synthetic manual claim-code handoff: owner create/status/revoke, distinct participant operator acceptance, workspace-wide owner reset, and migration `026`. It has no email/public-link delivery, preselected recipient/contact identity, or raw claim-code persistence; acceptance binds the authenticated synthetic participant internally without UI identity disclosure, the raw code is one-time create output, and only its hash is stored. Exact Docker migration rehearsal with real PostgreSQL two-acceptor and accept-versus-revoke races, production-built browser journey including owner accepted-state reload, live API smoke, rollback/restore, privacy-log scan, full backend/web tests, builds, and compose checks passed locally. Treat this capability as published only after the containing `main` commit's exact-SHA Web Sync CI is green. This does not make trial readiness or Active Goal V2 complete.

## Purpose

CaseProof is not sellable until a new lab can enter a trial workspace, understand the synthetic demo workflow, see what to do next, and use in-app guidance without Tina manually explaining the product.

This plan is product-source-of-truth guidance only. It does not enable PHI, production behavior, sending, uploads/storage, public links, automatic email, real lab exchange, AI runtime on real cases, or VA/external data sharing.

## Trial Readiness Requirements

1. CaseProof must be a visible web module/tab, not hidden infrastructure.
2. Tina must be able to create or invite a lab trial account/workspace through a controlled workspace/invite/demo flow.
3. Trial users must land in guided onboarding.
4. Demo mode must use synthetic data only.
5. The product must include a Getting Started / Setup Checklist.
6. The CaseProof module must explain what is enabled, disabled, missing, and next.
7. A trial lab must be able to understand the clinic-to-lab demo workflow without production setup.
8. The product must include a Trial Demo Route Map that explains the synthetic path, demo blockers, runtime-closed posture, and next evaluation step without enabling routing.
9. The product must include a Trial Milestone Map that shows first visit, demo review, owner-held staging rehearsal, closed pilot gate, demo-only workspace posture, unavailable runtime actions, not-saved decisions, and synthetic-only data scope without saving state, creating invites/workspaces, switching accounts, routing, sending, staging, launching pilots, calling AI, or using PHI.
10. The product must include a Trial Runway Summary that bridges synthetic demo review to owner-held staging and pilot gates without saving decisions, creating runtime actions, starting staging, starting a pilot, or using PHI.
11. The product must include a Trial Workspace Setup Snapshot that shows lab profile need, owner-held trial contact posture, synthetic demo scope, setup handoff visibility, not-created workspace provisioning, not-saved setup state, unavailable runtime path, and closed production boundary without saving setup state, delivering invites, provisioning accounts, switching accounts, starting staging, starting a pilot, or using PHI.
12. The product must include Lab Invite Readiness guidance that shows invite purpose, owner-held recipient review, guided workspace landing, synthetic demo boundary, not-sent invite delivery, not-provisioned account changes, not-saved trial state, and closed runtime path without creating or delivering invites, provisioning accounts, switching accounts, saving setup state, sending messages, opening public links, routing cases, starting staging, starting a pilot, enabling production, calling AI, or using PHI.
13. The product must include a Lab Onboarding Flow that shows owner-held handoff, first landing, guided demo review, report-back path, inactive delivery channel, not-created workspace, not-saved progress state, and closed data/runtime path without invite delivery, provisioning, saved onboarding/checklist/trial state, runtime actions, staging/pilot start, production enablement, AI, or PHI behavior.
14. The product must include a Setup Checklist Guide that shows checklist scan order, trial-user self-serve view, visible evidence to compare, owner follow-up, not-saved checklist state, closed setup actions, synthetic-only data scope, and static-help runtime off posture without checklist persistence, provisioning, runtime actions, staging/pilot start, production enablement, AI, or PHI behavior.
15. The product must include a Synthetic Demo Journey that makes the fake clinic-to-lab case story concrete without creating runtime state.
16. The product must include a Trial Report-Back Checklist that tells a lab what to report after the synthetic journey without saving notes, acceptance, decisions, checklist state, routing, staging requests, runtime action, or PHI behavior.
17. The product must include Trial Readiness Questions that help a lab and owner ask what was followable, which setup gaps remain, whether staging is worth scoping, and what must stay closed without saving answers, notes, acceptance, approvals, routing, staging requests, runtime action, or PHI behavior.
18. The product must include a Case Packet Evidence Preview that makes packet facts, requirement proof, timeline proof, human-review cues, and evidence boundaries visible without saving review state, approving, routing, staging, sending, exchanging, storing files, calling AI, or using PHI.
19. The product must include Missing Info Interpretation that explains open missing-info cues, review focus, human-review ownership, packet impact, and closed delivery/decision boundaries without saving requests, notes, messages, approvals, packet changes, routing, staging requests, runtime action, or PHI behavior.
20. The product must include External Exchange Draft Blockers that explain why synthetic route candidates remain blocked, what evidence is missing or gated, and what the next safe human-owned action is without saving drafts, approving, routing, sending, exchanging, storing files, calling AI, or using PHI.
21. The product must include a Trial Help Center with Help Topics, Quick Answers, and AI Help Boundaries that answers first-visit questions and states AI-help boundaries before any AI help runtime exists.
22. The product must include a Trial Readout / progress snapshot that summarizes demo review status, synthetic proof posture, route blockers, closed runtime gates, and human-owned follow-up without enabling approval, routing, saved review state, or staging.
23. The product must include a Trial Decision Brief that turns the Trial Readout into an owner-readable staging-scope summary without saving go/no-go state, approval, notes, checklist state, routing, staging requests, or pilot behavior.
24. The product must include a Controlled Staging Scope Brief that previews the synthetic evidence, workspace need, exclusions, and owner-held evidence required before staging without saving staging state, requests, notes, execution windows, approvals, or runtime behavior.
25. The product must include Controlled Staging Demo Readiness that rehearses what a controlled staging demo would inspect using synthetic proof only, while keeping scope notes, lab feedback, go/no-go discussion, staging execution, pilot promotion, AI runtime, real-case entry, and PHI behavior closed.
26. The product must include Controlled Staging Demo Review that lets a trial lab and owner compare the owner-held synthetic review packet, lab feedback, support rehearsal, and later pilot question while keeping saved findings, approval, staging/pilot execution, production enablement, AI runtime, real-case entry, and PHI behavior closed.
27. The product must include Production Pilot Gate Review that lets a trial lab and owner inspect staging review, pilot-candidate posture, production packet needs, support plan, gate decision boundary, closed PHI entry, runtime switch, and pilot launch boundary without saving decisions, nominating a pilot, selecting a real case, enabling production, launching a pilot, calling AI, or using PHI.
28. The product must include Pilot Gate Next Action that makes the owner packet, missing proof, lab follow-up posture, closed pilot posture, saved-next-step absence, unavailable pilot request path, off runtime state, and synthetic-only data scope visible without saving next steps, creating pilot requests, launching pilots, enabling production, calling AI, or using PHI.
29. The product must include a Trial Review Worksheet that carries the Trial Evaluation Scorecard into self-guided review with followability, evidence, blocker, and owner-handoff checks without saving answers, notes, scores, comments, decisions, signoff, runtime action, AI runtime, production behavior, or PHI behavior.
30. The product must include a Review-To-Readout Handoff that turns self-guided review into Trial Readout cues with synthetic proof, blocker translation, and owner follow-up without saving readouts, notes, answers, checklist state, decisions, runtime transition, AI runtime, production behavior, or PHI behavior.
31. The product must include a Trial Outcome Brief that summarizes what the synthetic trial demonstrates and what still blocks staging or pilot without saving approval, go/no-go state, trial acceptance, staging signoff, runtime action, AI runtime, production behavior, or PHI behavior.
32. The product must include a Trial Setup Handoff that turns the trial outcome, exchange blockers, and next safe action into owner-readable setup guidance without saving notes, signoff, checklist state, staging state, pilot state, invites, account changes, delivery, exchange, AI runtime, production behavior, or PHI behavior.
33. The product must include Controlled Staging Prerequisites that explain owner setup evidence, missing setup items, workspace prerequisite, safety prerequisite, runtime prerequisite, and still-closed gates without saving notes, signoff, staging decisions, checklist state, invite/workspace/account changes, delivery, exchange, AI runtime, production behavior, or PHI behavior.
34. The product must include Staging And Pilot Review guidance that makes owner review inputs and production pilot prerequisites self-serve without saving notes, decisions, signoff, checklist state, staging requests, pilot state, invite/workspace/account changes, delivery, exchange, AI runtime, production enablement, controlled staging start, production pilot start, real case entry, or PHI behavior.
35. The path from trial workspace to controlled staging demo to production pilot must be explicit and gated.
36. The module must provide a prominent first-visit Start/Continue cue before its long content. The cue must derive status from the existing synthetic preset and gated pointer, prepare without automatically saving, resume the exact saved packet/checkpoint, keep production session-only, and add no account, completion, decision, routing, approval, or delivery state.
37. The final guided checkpoint must provide an explicit handoff to the existing Trial Readout, activate the Review stage, move focus to the readout, and explain packet/checkpoint/readout/decision posture without saving completion, approval, answers, notes, decisions, staging state, pilot state, or a new pointer field.
38. An active actor-scoped synthetic workspace must persist only five fixed review checkpoints per minimized packet, resume the first unrecorded checkpoint after reload, remain viewer-readable/operator-writable, and delete progress on reset without accepting answers, free text, notes, approvals, routes, sends, uploads, exchange, AI, production state, identity, or PHI.

## Visible Product Ladder

1. CaseProof module/tab.
2. CaseProof readiness panel.
3. Synthetic trial packet workbench with selectable demo-only packets, transient status filters, a five-step packet journey, and read-only evidence/status drill-in.
4. Guided Start / Demo / Review / Staging / Status module navigation.
5. Synthetic demo workflow.
6. Synthetic demo journey.
7. Trial report-back checklist.
8. Trial readiness questions.
9. Case packet evidence preview.
10. Missing-info interpretation.
11. External exchange draft blockers.
12. Trial demo route map.
13. Trial milestone map.
14. Trial runway summary.
15. Trial workspace setup snapshot.
16. Lab invite readiness.
17. Lab onboarding flow.
18. Setup checklist guide.
19. Trial help center with quick answers.
20. Trial evaluation scorecard.
21. Trial review worksheet.
22. Trial readout / progress snapshot.
23. Trial decision brief.
24. Controlled staging scope brief.
25. Controlled staging demo readiness.
26. Trial workspace model.
27. Lab invite/onboarding flow.
28. Setup checklist.
29. Static help center.
30. AI help assistant plan.
31. Controlled staging demo.
32. Production pilot gate.
33. Pilot evidence checklist.
34. Pilot gate next action.
35. Trial outcome brief.
36. Trial setup handoff.
37. Controlled staging prerequisites.
38. Staging and pilot review.
39. Guided final-checkpoint-to-Trial-Readout handoff.
40. Actor-scoped per-packet review checkpoint continuity.

## Current Visible Module State

Current actor-scoped review-progress update: an active synthetic workspace now persists five fixed review checkpoints independently for each of its three minimized packet summaries. Operator/admin users can record or clear a checkpoint, reload, and continue at the first unrecorded step; viewers can inspect counts but cannot write. The server derives actor/workspace scope, uses optimistic revisions, and reset removes onboarding plus review-progress rows before retiring the synthetic workspace. Storage is limited to actor/workspace/packet scope metadata, schema version, optimistic revision, five fixed booleans, and timestamps; no patient or clinical identifiers, answers, free text, notes, approvals, routes, sends, uploads, exchange, AI, production state, or PHI are accepted. This supersedes older browser-only/session-only statements for an active actor-scoped workspace; the fixed local demo remains session/browser-local when no backend workspace is active.

Current first-visit entry update: the module now places `CaseProof demo start` directly below its header. A first-time user sees the selected synthetic preset, Not started posture, synthetic-only boundary, and one Start action before the long module content. The same cue becomes setup ready, saved ready, saved checkpoint, saved final checkpoint, or guided demo in progress from existing state. Start only prepares the immutable preview, Continue restores the exact saved packet/checkpoint, and an active action returns focus to the current review heading. No new persistence field, storage key, completion state, answer, note, decision, identity, invite, provisioning, route, approval, send, or production behavior exists.

Current final-checkpoint handoff update: step five of the guided synthetic packet review now provides `Open Trial Readout`. It activates the Review stage, focuses the existing Trial Readout, and shows a derived-only packet/checkpoint summary. The destination distinguishes current, saved, ready, and not-started posture while keeping readout state `Derived only` and decision state `Not saved`. Opening the handoff does not advance or persist progress, save completion, create a decision, or call a backend/runtime path. The next visible continuation should take a trial lab from the Trial Readout to the existing Trial Report-Back Checklist without adding saved state.

Current selected-case review update: a trial user can select one actor-scoped synthetic workspace summary and carry it through the existing Case Packets, Missing Info, External Exchange Drafts, and Trial Readout surfaces. The handoff uses only minimized bounded summary labels and fails closed when actor/workspace scope cannot be verified. It does not expose identifiers, create packet or review state, save notes or decisions, route, send, upload, call AI, enable production, or accept PHI.

Current continue-demo update: an explicitly enabled Vite development build may persist one synthetic trial-workspace draft pointer in the local browser. The strict v2 record contains only schema version, one allowlisted fixed synthetic packet label, save time, and a nullable bounded guided-step index; the module re-derives all visible details from the immutable preset and shows ready-to-begin, continue-after-reload, final-checkpoint review, restart, preset-changed, remove, invalid-record, and storage-unavailable states. Valid v1 pointers migrate without inventing guided progress. References below to unsaved or non-persisted trial state mean no backend workspace/account/invite/checklist answer/review note/decision state is created. A final saved checkpoint is not approval, routing, sending, or completion of human review. Production builds cannot enable this local path, and it remains separate from invite delivery, provisioning, sending, uploads, public links, lab exchange, AI, PHI, and production behavior.

The primary CaseProof tab now opens with a selectable `Synthetic Trial Workbench` backed by three immutable demo packets and a Start / Demo / Review / Staging / Status navigator over the existing module. The selected packet drives an owner-facing `Trial workspace entry draft`: Tina can prepare a deeply frozen local preview, inspect reviewer, invite-not-created-or-delivered, not-provisioned, staging-blocked, synthetic-only, read-only/not-saved, setup-checklist, and next-safe-action posture, begin or continue the matching five-checkpoint guided demo, restart at step one, or reset with focus returned to Prepare. Packet/filter changes invalidate mismatched in-memory state and never apply saved progress to another preset. No workspace, account, membership, invite, delivery, answer, note, or decision state is created. It also exposes a read-only `Trial Lab Start Here` section, `Trial Demo Route Map` section, `Trial Milestone Map` section with `Milestone Path` / `Milestone Boundaries` lanes, `Trial Runway Summary` section with `Review Runway` / `Runway Boundaries` lanes, `Trial Workspace Setup Snapshot` section with `Workspace Snapshot` / `Closed Boundaries` lanes, `Lab Invite Readiness` section with `Invite Readiness` / `Closed Invite Actions` lanes, `Lab Onboarding Flow` section with `Onboarding Path` / `Closed Onboarding Actions` lanes, `Setup Checklist Guide` section with `Checklist Path` / `Closed Checklist State` lanes, `Trial Help Center` with `Help Topics` / `Quick Answers` / `AI Help Boundaries` lanes, `Trial Workspace` surface with a `Trial Onboarding Path`, `Trial Gate Checklist`, `Trial Execution State` section, `Trial Evaluation` section, `Trial Evaluation Scorecard` section with `Evaluation Signals` / `Scorecard Boundaries` lanes, `Trial Review Worksheet` section with `Review Worksheet` / `Worksheet Boundaries` lanes, `Self-Guided Review` section, `Review-To-Readout Handoff` section with `Handoff Steps` / `Closed Handoff Actions` lanes, `Trial Readout` section, `Trial Decision Brief` section, `Controlled Staging Scope Brief` section, `Controlled Staging Readiness` section, `Controlled Staging Demo Readiness` section with `Demo Readiness` / `Demo Boundaries` lanes, `Controlled Staging Demo Review` section with `Demo Review Packet` / `Review Boundaries` lanes, `Production Pilot Path` section, `Pilot Evidence Checklist` section, `Production Pilot Gate Review` section with `Gate Review Packet` / `Launch Boundaries` lanes, `Pilot Gate Next Action` section with `Next Action Packet` / `Closed Runtime Actions` lanes, `Trial Outcome Brief` section, `Trial Setup Handoff` / `Handoff Boundaries` surface inside `Next Safe Action`, `Controlled Staging Prerequisites` surface with `Owner Setup Evidence` / `Prerequisite Boundaries` lanes inside `Next Safe Action`, `Staging And Pilot Review` surface with `Review Inputs` / `Pilot Prerequisites` lanes inside `Next Safe Action`, dedicated `Guided Onboarding` section, passive `Demo Walkthrough` / `Demo Guardrails` lane, a `Synthetic Demo Journey` / `Journey Boundaries` surface, a `Trial Report-Back Checklist` / `Report-Back Boundaries` surface, a `Trial Readiness Questions` / `Question Boundaries` surface in the synthetic workflow section, a `Case Packet Evidence Preview` / `Evidence Boundaries` surface in the Case Packets section, a `Missing Info Interpretation` / `Interpretation Boundaries` surface in the Missing Info section, and an `External Exchange Draft Blockers` / `Exchange Draft Interpretation` surface in the External Exchange Drafts section.

The visible path is intentionally passive:

- open the synthetic demo workspace;
- start from Trial Lab Start Here for first-visit path guidance;
- scan the Trial Demo Route Map to see the synthetic workspace, packet review, missing-info review, route blockers, closed gates, and human-owned next safe action on one page;
- inspect the Trial Milestone Map to see first visit, demo review, owner-held staging rehearsal, closed pilot gate, demo-only workspace posture, unavailable runtime actions, not-saved decisions, and synthetic-only data scope;
- inspect the Trial Runway Summary to see demo review available now, owner review human-owned, staging readiness prerequisite-only, pilot gate closed, runtime actions unavailable, decision state not saved, production path owner-gated, and data scope synthetic-only;
- inspect the Trial Workspace Setup Snapshot to see lab profile need, owner-held trial contact posture, synthetic demo scope, setup handoff visibility, closed workspace provisioning, unsaved setup state, unavailable runtime path, and closed production boundary;
- inspect Lab Invite Readiness to see invite purpose, owner-held recipient review, guided workspace landing, synthetic demo boundary, not-sent invite delivery, not-provisioned account changes, unsaved trial state, and closed runtime path;
- inspect Lab Onboarding Flow to see owner-held handoff, first landing, guided demo review, report-back path, inactive delivery channel, not-created workspace, not-saved progress state, and closed data/runtime path;
- inspect Setup Checklist Guide to see checklist scan order, self-serve trial-user view, visible evidence to compare, owner follow-up, not-saved checklist state, closed setup actions, synthetic-only data scope, and static-help runtime off posture;
- review the setup checklist;
- use the Trial Help Center to answer where to start, what CaseProof is, what can be inspected, what stays outside the app, where to learn more, how to review a synthetic packet, why sending stays closed, what to report back, and how AI help remains future/docs-only;
- inspect synthetic packet readiness;
- follow the demo walkthrough from workspace start to packet readiness, missing-info review, route blockers, and next safe action;
- follow the Synthetic Demo Journey from synthetic clinic to synthetic lab, demo case packet, missing-info draft, exchange draft, human review, and next safe action;
- inspect Journey Boundaries showing generated-only data, unavailable runtime actions, not-saved decision state, and owner handoff outside the app;
- use the Trial Report-Back Checklist to name workflow clarity, packet evidence, missing-info clarity, route blockers, not-saved report state, outside-app owner follow-up, not-granted trial approval, and synthetic-only data boundaries;
- use Trial Readiness Questions to ask whether the lab can follow the story, which setup gaps remain, whether controlled staging is worth scoping, and what must stay closed, while seeing that answers are not captured and approval is not granted;
- inspect the Case Packet Evidence Preview to see generated packet facts, requirement proof, timeline proof, human-review cues, synthetic-only evidence source, not-granted approval, unavailable runtime path, and closed storage/sending boundaries;
- inspect Missing Info Interpretation to understand the open missing-info cue, review focus, human-review ownership, packet impact, draft-only request state, unavailable delivery, not-saved decision state, and synthetic-only data scope;
- inspect External Exchange Draft Blockers to understand dispatch, persistence, sharing, protected-data, blocker-count, route-choice review, human-review, draft-state, delivery, decision-state, and synthetic-data boundaries before any exchange can be scoped;
- see demo guardrails that keep synthetic data, delivery, AI, and trial result posture explicit;
- confirm the next human-owned setup action;
- inspect controlled trial execution state showing demo-only scope, not-provisioned trial account state, guided-only trial landing, not-started execution, closed controlled-staging and production-pilot gates, unavailable exchange, and AI runtime off;
- review a lab-facing evaluation readout that names what to judge, which synthetic evidence to inspect, what trial-fit questions remain, and why trial execution and go-live stay closed;
- inspect the Trial Evaluation Scorecard to compare workflow clarity, packet evidence, route blockers, owner follow-up, not-saved score state, unavailable runtime path, synthetic-only data scope, and AI-off posture before self-guided review;
- use the Trial Review Worksheet to carry followability, evidence, blocker, and owner-handoff checks into self-guided review while answers, scores, notes, comments, decisions, signoff, runtime actions, AI, and PHI stay unavailable;
- follow a self-guided review script that orients to the demo workspace, walks packet readiness, inspects lab route posture, confirms closed gates, and decides trial fit;
- answer review prompts that ask whether the flow is followable, synthetic-only, visibly blocked where needed, and human-owned for the next action;
- inspect the Review-To-Readout Handoff to turn self-guided review into a Trial Readout bridge with synthetic proof, blocker translation, owner follow-up cues, not-saved readout state, unavailable runtime transitions, synthetic-only data, and AI-off boundaries;
- inspect the Trial Readout progress snapshot that summarizes review status, synthetic proof, blocked route posture, closed runtime gates, and owner follow-up before any staging decision;
- use the final guided checkpoint handoff to activate Review, focus Trial Readout, and inspect a derived-only packet/checkpoint summary without saving completion, approval, readout, or decision state;
- review the Trial Decision Brief that summarizes demo followability, synthetic evidence posture, route blockers, closed gates, decision ownership, not-saved decision state, scope-only next step, and blocked runtime outcomes before controlled staging readiness;
- inspect the Controlled Staging Scope Brief that previews the scope question, synthetic demo candidate evidence, future workspace need, owner-held evidence record, not-started staging, unavailable runtime actions, AI/PHI off posture, and separate pilot gates before staging readiness;
- inspect controlled staging readiness that shows demo review evidence, workspace scope, account/lab proof, route posture, owner staging decision, synthetic-only data boundary, unavailable runtime actions, and separate pilot promotion gates;
- inspect Controlled Staging Demo Readiness to rehearse the synthetic evidence bundle, readiness question, outside-app follow-up packet, staging execution boundary, unavailable runtime path, synthetic-only data boundary, and separate pilot boundary before any staging demo is planned;
- inspect Controlled Staging Demo Review to compare the owner-held review packet, lab feedback, support rehearsal, later pilot question, saved-finding boundary, unavailable execution path, synthetic data scope, and AI/clinical-off posture before any pilot gate is considered;
- inspect the production pilot path that shows staging outcome required first, owner go/no-go not granted, one-case pilot scope, owner-held evidence package, closed PHI approval, production flag off, unavailable operational exchange, and rollback/support required;
- inspect the pilot evidence checklist that shows demo proof available, staging proof owner-held, PHI gate proof closed, rollback/support proof required, owner GO not granted, pilot start blocked, production flag off, and runtime path unavailable;
- inspect Production Pilot Gate Review to see staging review required, pilot candidate not nominated, production packet not assembled, support plan required, gate decision outside the app, PHI entry closed, runtime switch off, and pilot launch blocked;
- inspect Pilot Gate Next Action to see the owner packet to prepare outside the app, missing proof, human-owned lab follow-up, closed pilot posture, no saved next step, unavailable pilot request path, runtime off state, and synthetic-only data scope;
- inspect the Trial Outcome Brief that summarizes what the synthetic trial demonstrates, what owner review remains, synthetic evidence posture, defined-only staging path, and still-blocked approval/runtime/production/AI-clinical outcomes;
- inspect the Trial Setup Handoff that turns trial outcome, exchange blockers, and next safe action into owner-readable setup guidance while workspace action, exchange action, decision record, and data scope stay closed or synthetic-only;
- inspect Controlled Staging Prerequisites to see owner-held evidence, outside-app scope note, minimized setup proof, owner question, not-saved staging decision, not-provisioned workspace prerequisite, closed safety prerequisite, and unavailable runtime prerequisite;
- inspect Staging And Pilot Review to see the self-serve review packet, owner-owned staging review, visible setup gaps, not-authorized pilot question, closed PHI gate, production flag off, unavailable operational route, and not-saved pilot decision;
- confirm that trial invite, workspace creation, live data, and pilot execution remain closed actions;
- see that workspace creation, invite delivery, exchange actions, and production pilot entry remain closed gates;
- follow static first-visit guidance for where to start, how to walk the synthetic demo, how to read minimized lab/account posture, and how to hand off closed gates for owner review.

This makes the trial runway easier to understand without creating accounts, delivering invites, sending email, issuing public links, uploading/storing files, calling AI, exchanging with labs, enabling production flags, switching accounts, or introducing PHI behavior.

## Trial Workspace Model

A trial workspace should be separate from Tina's VA/clinic workspace and from production doctor-office/lab accounts.

Minimum future fields:

- workspace kind: `trial_lab`, `demo_lab`, `doctor_office`, or `production_lab`;
- account scope: server-derived, never supplied by query/body/header;
- invite state: draft, invited, accepted, expired, revoked;
- demo mode: synthetic-only and visible in the UI;
- setup checklist state: read-only until a write-scope slice is explicitly approved;
- staging readiness: blocked until checklist, gates, and owner evidence are satisfied.

## Guided Onboarding

A trial user should land on a CaseProof onboarding surface that answers:

- What is CaseProof?
- What can I safely try right now?
- What data is synthetic?
- What is disabled?
- What setup is missing?
- What should I do next?
- What would be required before a controlled staging demo?
- What would be required before production pilot?

The onboarding surface should not expose PHI, production data, real lab exchange, public links, uploads, automatic email, or AI runtime on real cases.

## Getting Started / Setup Checklist

The checklist should be visible inside the CaseProof module and should include:

- Demo workspace visible.
- Synthetic demo data loaded.
- Account scope understood.
- Lab directory visible.
- Case packet preview visible.
- Missing-info state explained.
- External-exchange drafts disabled or gated.
- Trial runway summary visible.
- Trial workspace setup snapshot visible.
- Lab invite readiness visible.
- Lab onboarding flow visible.
- Setup checklist guide visible.
- Trial setup handoff visible.
- Controlled staging prerequisites visible.
- Staging and pilot review visible.
- Static help available.
- AI help not enabled.
- Production pilot blocked until owner/governance gate.

## Demo Mode

Demo mode must be synthetic-only.

Demo mode can show:

- synthetic accounts and memberships;
- synthetic lab directory rows;
- synthetic case packet requirements;
- synthetic missing-info examples;
- synthetic draft exchange blockers and route choices;
- a synthetic trial demo route map that explains route posture and blockers without sending;
- a synthetic trial workspace setup snapshot that explains lab profile need, owner-held trial contact posture, setup handoff visibility, unavailable runtime path, closed provisioning, unsaved setup state, and closed production boundary without saving setup, creating invites, provisioning accounts, switching accounts, starting staging/pilot, or using PHI;
- synthetic lab invite readiness guidance that explains future invite purpose, owner-held recipient review, guided workspace landing, synthetic demo boundary, not-sent invite delivery, not-provisioned account changes, unsaved trial state, and closed runtime path without creating or delivering invites, provisioning accounts, saving state, sending messages, opening public links, routing cases, starting staging/pilot, enabling production, calling AI, or using PHI;
- a synthetic demo journey that shows the fake clinic-to-lab story without runtime state;
- a synthetic trial report-back checklist that frames what a lab should report after the demo journey without saving notes, acceptance, decisions, checklist state, staging requests, routing, exchange, or PHI behavior;
- synthetic trial readiness questions that frame followability, setup gaps, staging-scope questions, and still-closed gates without capturing answers, saving notes, granting approval, routing, exchange, or PHI behavior;
- a synthetic trial review worksheet that frames followability, generated evidence, exchange blockers, and owner handoff questions without capturing answers, scores, notes, comments, decisions, signoff, runtime actions, AI runtime, or PHI behavior;
- synthetic case packet evidence preview that shows generated packet facts, requirement proof, timeline proof, human-review cues, and evidence boundaries without saving review state, approving, routing, sending, exchanging, storing files, calling AI, or using PHI;
- synthetic external exchange draft blockers that explain blocked route candidates, review focus, human-owned next action, draft-only state, unavailable delivery, not-saved decision state, and data boundaries without saving drafts, approving, routing, sending, exchanging, storing files, calling AI, or using PHI;
- a synthetic trial readout that summarizes generated demo proof, route blockers, closed runtime gates, and human-owned next steps without saving review state;
- a synthetic trial decision brief that explains staging-scope inputs and no-go/no-save boundaries without approving, routing, or starting staging;
- a synthetic controlled staging scope brief that names staging-scope inputs and exclusions without staging state, requests, notes, execution windows, approval, or runtime behavior;
- a synthetic trial outcome brief that summarizes demo outcome and blocked staging/pilot outcomes without approval, go/no-go state, trial acceptance, staging signoff, runtime action, AI runtime, production behavior, or PHI behavior;
- a synthetic trial setup handoff that explains the handoff summary, owner-held evidence, lab trial question, next owner action, closed workspace actions, unavailable exchange actions, not-saved decisions, and synthetic-only data scope without saving notes, signoff, checklist state, staging state, pilot state, invites, account changes, delivery, exchange, AI runtime, or PHI behavior;
- synthetic controlled staging prerequisites that explain owner-held evidence, outside-app scope note, minimized setup proof, not-saved staging decision, not-provisioned workspace prerequisite, closed safety prerequisite, and unavailable runtime prerequisite without saving notes, signoff, staging decisions, checklist state, invite/workspace/account changes, delivery, exchange, AI runtime, or PHI behavior;
- synthetic staging and pilot review guidance that explains owner review inputs, setup gaps, closed PHI gate, production flag off, unavailable operational route, and not-saved pilot decision without saving notes, signoff, staging requests, pilot state, invite/workspace/account changes, delivery, exchange, AI runtime, production enablement, real case entry, or PHI behavior;
- synthetic setup checklist status.

Demo mode must not show:

- real patient identifiers;
- PHI;
- real case photos or attachments;
- production lab exchange;
- public/no-login links;
- upload/storage paths;
- automatic email;
- AI runtime on real cases;
- VA or external data sharing.

## Internal Retest Position

After a non-empty initial fixed observation, the accepted synthetic participant may complete exactly one server-authoritative in-place retest through `Setup -> Review -> Report-Back -> Readout`. The owner sees only fixed-category comparison results: `resolved`, `repeated`, or `new`. The two-attempt limit and server-only `completed_at` marker are authoritative. This is facilitated internal synthetic usability capability, not independent outside-lab validation, and it does not move the product into production readiness.

The product path is:

1. Synthetic demo workspace.
2. Synthetic demo journey.
3. Trial report-back checklist.
4. External exchange draft blocker review.
5. Trial lab onboarding.
6. Trial evaluation scorecard.
7. Trial review worksheet.
8. Trial readout and decision brief.
9. Controlled staging scope brief.
10. Controlled staging demo.
11. Production Pilot Path visibility.
12. Pilot evidence checklist.
13. Trial outcome brief.
14. Trial setup handoff.
15. Trial workspace setup snapshot.
16. Controlled staging prerequisites.
17. Staging and pilot review.
18. Production pilot gate review.
19. Owner-approved limited production pilot.

Each step must make the next gate visible without enabling the next gate accidentally.
