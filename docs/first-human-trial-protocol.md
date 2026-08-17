# First Human Trial Protocol

## Synthetic Handoff Inspection

In Internal Synthetic Test, after Review is complete the participant must open External Exchange Drafts before each existing Prepare rehearsal or Record rehearsal transition can be saved. Widget-only clicks cannot finish the Review-stage handoff gate. Inspection is session-only and is not identity proof. Regular Trial is unchanged. See `docs/caseproof-synthetic-handoff-inspection.md`. Published at feature `95300d22` with repair `cf7aac28`; exact-SHA Web Sync CI run `31982842963` passed all four jobs.

## Synthetic Review Inspection

In Internal Synthetic Test Review, the participant must open each matching existing surface before the existing packet-review checkbox can be recorded. Box-only clicks cannot finish Review. Inspection is session-only, packet-scoped, and is not identity proof. Regular Trial is unchanged. Published resolution and production-hold still gate route and human-ownership. See `docs/caseproof-synthetic-review-inspection.md`. Published at feature `5f2a5aae` with repairs `4121c773` and `4ccbec77`; exact-SHA Web Sync CI run `31980748263` passed all four jobs.

## Synthetic Setup Inspection

In Internal Synthetic Test Setup, the participant must open each matching existing surface before the existing onboarding checkbox can be recorded. Box-only clicks cannot finish Setup. Inspection is session-only and is not identity proof. See `docs/caseproof-synthetic-setup-inspection.md`. Published at feature `0103e524` with repairs `85c1cc60` and `f5d1b831`; exact-SHA Web Sync CI run `31967551596` passed all four jobs.

## Synthetic Resolution Exercise

Before an internal tester can finish Review, handoff, Report-Back, or Readout, the visible workflow requires one fixed **Record synthetic resolution** action for the exact missing-information packet. The marker is bound to the authenticated participant, workspace, summary, and current Review revision. It contains no free text or clinical answer and does not alter packet facts. Owners see only the minimized workflow stage. See `docs/caseproof-synthetic-missing-information-resolution.md`.

Completion of this action by browser automation, Tina, or an assisted tester remains internal synthetic rehearsal. It does not establish real-world identity, comprehension, independent human completion, unfamiliarity, outside-lab validation, clinical correctness, approval, production readiness, or PHI authority. Only an actually observed participant-controlled session may produce human observations under this protocol.

The implementation is published at exact SHA `310b1118d4ffff2efc41ba89e3d1ad6d92fa9bb8`; Web Sync CI run `31822691407` passed all four jobs. Automated proof, including responsive owner/participant browser journeys, does not satisfy the human-observation requirement in this protocol.

## Relationship To The Internal Observation Record

The owner-only Internal Synthetic Observation Record is a facilitated synthetic-session artifact, not a first-human-trial result. New records require the fixed context `unfamiliar_dental_tester_observed` or `assisted_rehearsal`; the former records only the owner's observation and does not verify identity, independence, comprehension, or unfamiliarity. It is `If-Match` bound, immutable/idempotent on exact retry, deleted by reset, and contains no identity, actor ID, claim code, free text, screenshots, URLs, or stable participant identifier. It cannot prove independent human identity/completion, outside-lab validation, approval, production readiness, or PHI authority. See `docs/caseproof-facilitated-session-context.md`.

## Status and boundary

The visible **Run Internal Synthetic Test** workflow is published at exact SHA `b5bf46664d6db6b606385ace94944521abce20fe` and may be used to prepare this session from CaseProof without terminal use. That preparation, browser automation, or a Tina-assisted rehearsal is still not evidence that an unfamiliar human completed the trial. Human observations begin only when the participant actually controls the separate authenticated browser, and the owner must keep any resulting notes de-identified and factual.

The published provider-neutral hosted OIDC admission and current external-token handoff contract do not change this protocol. A post-login browser session does not prove the provider's interactive login, real-world participant identity, independent completion, provider configuration, hosted target admission, or applied ingress. Until those separate gates are factually completed, this protocol remains local, synthetic-only, and owner-controlled.

This is preparation for the first human trial, not a record that one occurred. Do not create a findings document, completion record, or claim of human completion until an actual session has been observed and the owner has made the required post-session attestation.

Run exactly one participant for no more than one hour. Use the local CaseProof synthetic staging profile only. No PHI, real patient identifiers, production accounts, uploads, sending, external sharing, or real clinical work are permitted.

## Roles

- **Owner:** starts the approved local handoff, provides the participant physical control of the browser, and performs cleanup.
- **Participant:** is unfamiliar with the workflow and controls the browser from the unsubmitted Join step through the visible trial journey. The participant has no terminal interaction.
- **Observer:** does not operate the participant browser and records the five most important points of confusion without putting PHI, claim codes, credentials, or participant identity into the notes.

The owner and observer must not coach the participant through private instructions. They may stop the session for safety or answer only the fixed operational boundary: this is a synthetic-only trial and the participant may abort at any time.

## Start the participant-controlled handoff

The existing launcher already provides participant-controlled mode; no additional switch is needed. From the repository root:

```powershell
cd sync-backend
$env:CASEPROOF_SYNTHETIC_STAGING_LABEL = "ccm-caseproof-synthetic-staging"
npm run caseproof:local-trial
```

The launcher prepares the local loopback-only synthetic stack, uses visible UI to prepare the owner workspace and one-time claim code, then opens a fresh headed participant browser. It selects the visible URL path and prefills the claim code, but never submits **Join workspace**. Hand the browser to the participant at that point. The participant, not the owner or observer, performs Join and every later browser action.

`independentHumanCompletion` remains `false` by design. A terminal receipt or `unfamiliar_dental_tester_observed` context is not proof of independent human completion, comprehension, participant identity, unfamiliarity, or absence of coaching. Do not change it to true or report completion from this internal record.

## During the one-hour session

1. Start a one-hour timer when control passes to the participant.
2. Keep the participant in the visible browser only. Do not give terminal, developer-tools, direct API, hidden URL, or state-injection access.
3. Keep all entered and displayed information synthetic. Stop immediately if PHI or a real identifier might be entered or displayed.
4. The observer records at most the top five confusions: the visible step, what the participant attempted, and the observed outcome. Use neutral, de-identified wording; do not record claim codes, URLs, screenshots, credentials, or free-form patient information.
5. End at the visible terminal state, at the one-hour limit, or earlier on any abort condition.

## Relationship To The Bounded Retest

The bounded follow-up retest is a separate facilitated internal synthetic capability. It permits exactly one server-authoritative in-place retest after a non-empty initial fixed observation, with the accepted participant repeating `Setup -> Review -> Report-Back -> Readout` and the owner comparing fixed `resolved`, `repeated`, or `new` categories. It is not independent outside-lab validation and must not be used to claim completion of this first-human protocol. The server-only `completed_at` marker and two-attempt limit remain authoritative.

## Abort and cleanup

Abort immediately for suspected PHI/real-identifier exposure, unexpected external request, production/non-loopback posture, participant discomfort, browser or guard failure, coaching pressure, or time limit expiration. Close or interrupt the participant session; the launcher is designed to stop the browser process tree and run scoped owner cleanup. Do not resume the same handoff after an abort.

For a rehearsal of the abort path without a participant, run:

```powershell
cd sync-backend
$env:CASEPROOF_SYNTHETIC_STAGING_LABEL = "ccm-caseproof-synthetic-staging"
npm run caseproof:local-trial -- --verify-abort-cleanup
```

After either completion or abort, the owner verifies the synthetic workspace/code cleanup using the launcher result. Preserve only the observer's de-identified top-five confusion notes and the owner's separate operational decision. Do not fabricate a findings report, human-trial completion, or compliance conclusion.
