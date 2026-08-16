# CaseProof Synthetic Setup Inspection

Updated: 2026-08-16
Status: published; controlled internal synthetic usability only

Published at feature commit `0103e52486f59d4de929d31fb3e99cceac486788` with CI-gate repair `85c1cc60bd9b3ce2341bddd716426c7724c7d26d` and Trial Home smoke repair `f5d1b831aba42bad71e33a3d10e3ecec19a90b4b`; exact-SHA Web Sync CI run `31967551596` passed `backend`, `web`, `security-scan`, and the complete `synthetic-staging` lifecycle.

## Purpose

In the Internal Synthetic Test, the accepted tester cannot finish Setup by ticking the four existing onboarding checkboxes. Each current step becomes recordable only after that tester opens the matching existing surface in the same verified actor/workspace browser session.

This is a guided inspection exercise. It does not add a fifth checkbox, a new table, or a new write contract. It does not prove identity, comprehension, independent human completion, outside-lab validation, approval, production readiness, or PHI authority.

## Authoritative Flow

1. The signed-in actor is an accepted `operator` in Internal Synthetic Test for exactly one active synthetic workspace.
2. The first unrecorded onboarding step becomes the one authoritative Trial Home action.
3. The tester opens the existing matching surface:
   - `review-demo-workflow` → Synthetic Demo Workflow
   - `inspect-packet-readiness` → Synthetic Trial Workbench
   - `review-closed-actions` → Workflow Boundaries
   - `identify-next-safe-action` → Next Safe Action
4. Inspection is session-only. Reload, actor change, and workspace change clear it. Already saved onboarding steps remain saved.
5. After the matching surface is opened, the tester records that existing onboarding step through the current onboarding GET/PUT and ETag.
6. Box-only clicks on an uninspected step fail closed in the Internal Synthetic Test UI. The ordinary Trial path is unchanged.
7. Owner progress stays the existing minimized `setup` stage. No actor ID, email, token, claim code, or provider fact is shown.

## Runtime Contract

- Scope: Internal Synthetic Test participant writes only.
- Persistence: existing onboarding progress row and revision only.
- Inspection state: in-memory, actor- and workspace-bound, never stored.
- Owner projection: unchanged and identity-free.
- Regular Trial `/caseproof/trial` checklist behavior is unchanged.

## Evidence Meaning

Recording a setup step proves only that this authenticated Internal Synthetic Test participant opened the matching existing surface in this browser session and saved the existing onboarding checkbox. Browser automation and Tina-assisted rehearsal remain assisted internal synthetic evidence.

## Closed Boundaries

No PHI, real patient identifier, VA data, new invitation, send, email, upload/storage expansion, public link, real lab exchange, AI/model call, production enablement, deployment, external sharing, or paid/vendor action is introduced. Verify tester access was inspected and not built because join, snapshot, and Trial Home already prove access without exposing `/v1/me` identity fields.
