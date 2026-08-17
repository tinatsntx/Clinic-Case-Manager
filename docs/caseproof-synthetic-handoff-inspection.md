# CaseProof Synthetic Handoff Inspection

Updated: 2026-08-16
Status: published; controlled internal synthetic usability only

Published at feature commit `95300d22b628cb09b875e22270f18a449e1ac8bc` with Trial Home settle repair `cf7aac2849c49a014c769e072d27e578c142d7ee`; exact-SHA Web Sync CI run `31982842963` passed `backend`, `web`, `security-scan`, and the complete `synthetic-staging` lifecycle.

## Purpose

In the Internal Synthetic Test, the accepted tester cannot finish the Review-stage manual-handoff gate by clicking Prepare rehearsal or Record rehearsal. Each current rehearsal transition becomes recordable only after that tester opens External Exchange Drafts in the same verified actor/workspace browser session.

This is a guided inspection exercise. It does not add a new table, a new write contract, or a delivery channel. It does not replace the published Review Inspection, missing-information resolution, or production-hold gates. It does not prove identity, comprehension, independent human completion, outside-lab validation, approval, production readiness, or PHI authority.

## Authoritative Flow

1. The signed-in actor is an accepted `operator` in Internal Synthetic Test for exactly one active synthetic workspace, with Review already `15/15`.
2. The first pending rehearsal transition on the first incomplete packet becomes the one authoritative Trial Home action.
3. The tester opens the existing External Exchange Drafts surface.
4. Inspection is session-only and scoped to actor, workspace, packet, and next state (`rehearsal_prepared` or `rehearsal_recorded`). Reload, actor change, workspace change, a later packet, and the other transition do not inherit a prior inspection. Already saved rehearsal states remain saved.
5. After External Exchange Drafts is opened, the tester records that existing transition through the current handoff GET/PUT and ETag.
6. Widget-only Prepare/Record clicks fail closed in the Internal Synthetic Test UI. The ordinary Trial path is unchanged.
7. Route and human-ownership review, and therefore these rehearsal writes, still require the published resolution marker and `continue_human_review`.
8. Owner progress stays the existing minimized `review` stage until all three rehearsals are recorded. No actor ID, email, token, claim code, or provider fact is shown.

## Runtime Contract

- Scope: Internal Synthetic Test participant writes only.
- Persistence: existing handoff-rehearsal row and revision only.
- Inspection state: in-memory, actor-, workspace-, packet-, and transition-bound, never stored.
- Owner projection: unchanged and identity-free.
- Regular Trial `/caseproof/trial` rehearsal-widget behavior is unchanged.

## Evidence Meaning

Recording a rehearsal transition proves only that this authenticated Internal Synthetic Test participant opened External Exchange Drafts in this browser session and saved the existing prepared or recorded rehearsal state. Browser automation and Tina-assisted rehearsal remain assisted internal synthetic evidence.

## Closed Boundaries

No PHI, real patient identifier, VA data, new invitation, send, email, upload/storage expansion, public link, real lab exchange, AI/model call, production enablement, deployment, external sharing, or paid/vendor action is introduced.
