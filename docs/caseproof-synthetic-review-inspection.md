# CaseProof Synthetic Review Inspection

Updated: 2026-08-16
Status: published; controlled internal synthetic usability only

Published at feature commit `5f2a5aaee8d5baf92295545596b507aaca207a76` with inspect-on-open repair `4121c773c67586f5ba413e9532be648f4219cab6` and browser-smoke locator repair `4ccbec7730ddae69db34a035657be6d41ba3a51d`; exact-SHA Web Sync CI run `31980748263` passed `backend`, `web`, `security-scan`, and the complete `synthetic-staging` lifecycle.

## Purpose

In the Internal Synthetic Test, the accepted tester cannot finish Review by ticking the five existing packet-review checkboxes. Each current checkpoint becomes recordable only after that tester opens the matching existing surface in the same verified actor/workspace browser session.

This is a guided inspection exercise. It does not add a sixth checkpoint, a new table, or a new write contract. It does not replace the published missing-information resolution or production-hold gates. It does not prove identity, comprehension, independent human completion, outside-lab validation, approval, production readiness, or PHI authority.

## Authoritative Flow

1. The signed-in actor is an accepted `operator` in Internal Synthetic Test for exactly one active synthetic workspace, with Setup already current.
2. The first unrecorded Review checkpoint on the first incomplete packet becomes the one authoritative Trial Home action.
3. The tester opens the existing matching surface:
   - `intake` / `evidence` → Case Packets
   - `missing` → Missing Info
   - `route` → External Exchange Drafts
   - `review` → Trial Readout
4. Inspection is session-only and packet-scoped. Reload, actor change, workspace change, and a later packet do not inherit a prior packet's inspection. Already saved Review checkpoints remain saved.
5. After the matching surface is opened, the tester records that existing Review checkpoint through the current review GET/PUT and ETag.
6. Box-only clicks on an uninspected checkpoint fail closed in the Internal Synthetic Test UI. The ordinary Trial path is unchanged.
7. Route and human-ownership checkpoints still require the published resolution marker and `continue_human_review` before they can be recorded.
8. Owner progress stays the existing minimized `review` stage. No actor ID, email, token, claim code, or provider fact is shown.

## Runtime Contract

- Scope: Internal Synthetic Test participant writes only.
- Persistence: existing review-progress row and revision only.
- Inspection state: in-memory, actor-, workspace-, and packet-bound, never stored.
- Owner projection: unchanged and identity-free.
- Regular Trial `/caseproof/trial` checklist behavior is unchanged.

## Evidence Meaning

Recording a review checkpoint proves only that this authenticated Internal Synthetic Test participant opened the matching existing surface in this browser session and saved the existing review checkbox. Browser automation and Tina-assisted rehearsal remain assisted internal synthetic evidence.

## Closed Boundaries

No PHI, real patient identifier, VA data, new invitation, send, email, upload/storage expansion, public link, real lab exchange, AI/model call, production enablement, deployment, external sharing, or paid/vendor action is introduced.
