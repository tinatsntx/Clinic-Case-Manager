# CaseProof Internal Synthetic Test

Updated: 2026-08-16

## Current Report-Back Inspection Milestone

The accepted tester can no longer finish Report-Back by clicking the five existing radios. Each current unanswered category becomes answerable only after the tester opens the matching existing surface in this session: Trial Workbench, Case Packets, Missing Info, External Exchange Drafts, then Trial Readout. Inspection is session-only and category-scoped. The existing report-back GET/PUT and ETag remain the only write. Published Handoff Inspection, Review Inspection, Setup Inspection, resolution, and production-hold gates remain in force. See `docs/caseproof-synthetic-report-back-inspection.md`. This remains internal synthetic usability evidence, not identity proof, independent human completion, or outside-lab validation.

## Current Setup Inspection Milestone

The accepted tester can no longer finish Setup by ticking the four existing checkboxes. Each current onboarding step becomes the one authoritative action and is recordable only after the tester opens the matching existing surface in this session: **Open demo workflow**, **Open packet readiness**, **Open closed actions**, then **Open next safe action**. Inspection is session-only. The existing onboarding GET/PUT and ETag remain the only write. See `docs/caseproof-synthetic-setup-inspection.md`. This remains internal synthetic usability evidence, not identity proof, independent human completion, or outside-lab validation.

## Current Handoff Inspection Milestone

The accepted tester can no longer finish the Review-stage manual-handoff gate by clicking Prepare rehearsal or Record rehearsal. Each current rehearsal transition becomes recordable only after the tester opens External Exchange Drafts in this session. Inspection is session-only and scoped to packet plus next state. The existing handoff GET/PUT and ETag remain the only write. Published Review Inspection, resolution, and production-hold gates remain in force. See `docs/caseproof-synthetic-handoff-inspection.md`. This remains internal synthetic usability evidence, not identity proof, independent human completion, or outside-lab validation.

## Current Review Inspection Milestone

The accepted tester can no longer finish Review by ticking the five existing packet-review checkboxes. Each current checkpoint becomes recordable only after the tester opens the matching existing surface in this session: Case Packets, Missing Info, External Exchange Drafts, then Trial Readout. Inspection is session-only and packet-scoped. The existing review GET/PUT and ETag remain the only write. Published resolution and production-hold gates still close route and human-ownership until continue is current. See `docs/caseproof-synthetic-review-inspection.md`. This remains internal synthetic usability evidence, not identity proof, independent human completion, or outside-lab validation.

## Current Observation Record Milestone

The visible owner-only observation record now requires one fixed Facilitated Session Context: `unfamiliar_dental_tester_observed` or `assisted_rehearsal`. Automated proof always uses `assisted_rehearsal`; legacy records remain visibly `not_recorded`, and a follow-up retest inherits the source value unchanged. The write remains Report-Back revision-bound, immutable/idempotent on exact retry, and reset-scoped. See `docs/caseproof-facilitated-session-context.md` and `docs/caseproof-internal-synthetic-observation-record.md`. This remains internal facilitated usability evidence, not identity proof, independent human completion, or outside-lab validation.

## Purpose

The Internal Synthetic Test lets Tina prepare a bounded CaseProof usability session for another dental user from the web app, without terminal use. It is runnable product capability for internal rehearsal only. It is not outside-lab validation, independent-human proof, hosted admission, production readiness, or clinical evidence.

## Visible Workflow

1. Open CaseProof and choose **Run Internal Synthetic Test**.
2. The owner follows exactly one primary action at a time: prepare or resume the workspace, review the fixed tester setup, create the one-time code, copy the bounded tester handoff, wait for or refresh the tester stage, review the bounded Readout, or recover stale state. The handoff contains only the internal-test route, separate-browser instruction, distinct operator-test-user instruction, join choice, current one-time code, and synthetic-only warning.
3. The tester joins from a separate authenticated browser with the manual code and follows **Setup -> Review -> Report-Back -> Readout**. In Setup, Review, and Report-Back, each existing checkbox or unanswered choice is recorded only after the tester opens the matching existing surface.
4. The owner sees only the minimized stage and bounded fixed-choice result. Participant identity, actor IDs, detailed checkpoint activity, claim codes, and free text are not returned by the owner status API.
5. The owner resets the workspace after the session. Reset retires access and invalidates the code.

The server derives `not_prepared`, `ready_for_tester`, `joined`, `setup`, `review`, `report_back`, or `readout` inside one repeatable-read, read-only transaction. Duplicate, contradictory, cross-workspace, non-monotonic, or incomplete state fails closed. The compatibility `participantStatus` field remains present.

## Privacy And Concurrency Contract

- Raw codes are memory-only and disappear on reload, identity change, reset, or replacement. Only a hash is stored. The bounded tester handoff reaches the browser clipboard only after an owner gesture and is never persisted, automatically delivered by the app, or converted into a public link.
- Pino redacts direct and nested `claimCode` request/response shapes. Browser debug output never prints raw errors, URLs, tokens, or codes.
- Production-store Postgres rehearsal covers concurrent claims, claim versus reset, and replacement versus claim. Each race must end in one valid terminal state with no dangling active membership, reusable code, or progress residue.
- Browser proof uses owner and participant contexts at desktop, 390px, and 320px without retained screenshots, traces, videos, HAR files, or code-bearing logs.

## Closed Boundaries

Only synthetic data is allowed. PHI, real patient or VA information, production enablement or deployment, sending, email delivery, uploads or storage expansion, public links, real lab exchange, real-case AI, diagnostic or clinical behavior, external data sharing, and paid or vendor actions remain closed.

Automation, Tina-assisted rehearsal, and local browser proof must always be labeled as such. Only an actually observed unfamiliar human session may produce human observations, and those observations must never be fabricated or upgraded into independent outside-lab validation.

## Next Gate

Provider-neutral OIDC admission and restricted-ingress preflight are published at commit `5fdc354f` with exact-SHA CI run `31765896923`. Factual provider configuration, supported restricted ingress, named operations ownership, and one protected admitted hosted synthetic run remain separate action boundaries. This local context capability does not complete them.
