# CaseProof Synthetic Report-Back Inspection

Updated: 2026-08-17
Status: published; controlled internal synthetic usability only

Published at feature commit `6acc20654012832ac2c446d16cc37e3be4dbd1e7` with choice-focus repair `11efeee7a97e5969129dad63d0f7b94772cb1907`; exact-SHA Web Sync CI run `32046536981` passed `backend`, `web`, `security-scan`, and the complete `synthetic-staging` lifecycle.

## Purpose

In the Internal Synthetic Test, the accepted tester cannot finish Report-Back by clicking the five fixed radios. Each current unanswered choice becomes answerable only after that tester opens the matching existing surface in the same verified actor/workspace browser session.

This is a guided inspection exercise. It does not add a new table, a new write contract, or a delivery channel. It does not replace the published Handoff Inspection, Review Inspection, Setup Inspection, missing-information resolution, or production-hold gates. It does not prove identity, comprehension, independent human completion, outside-lab validation, approval, production readiness, or PHI authority.

## Authoritative Flow

1. The signed-in actor is an accepted `operator` in Internal Synthetic Test for exactly one active synthetic workspace, with Review already `15/15` and all three manual-handoff rehearsals recorded.
2. The first unanswered report-back category becomes the one authoritative Trial Home action.
3. The tester opens the existing matching surface:
   - `workflowClarity` → Trial Workbench
   - `packetEvidenceClarity` → Case Packets
   - `missingInformationClarity` → Missing Info
   - `routeOwnerClarity` → External Exchange Drafts
   - `trialReadoutClarity` → Trial Readout
4. Inspection is session-only and scoped to actor, workspace, and category. Reload, actor change, workspace change, and a later category do not inherit a prior inspection. Already saved report-back choices remain saved.
5. After the matching surface is opened, the tester answers that existing category through the current report-back radios and saves through the current report-back GET/PUT and ETag.
6. Radio-only clicks on an uninspected unanswered category fail closed in the Internal Synthetic Test UI. The ordinary Trial path is unchanged.
7. Route, human-ownership review, and therefore these report-back writes, still require the published resolution marker, `continue_human_review`, and recorded rehearsals.
8. Owner progress stays the existing minimized `report_back` stage until the five choices are saved. No actor ID, email, token, claim code, or provider fact is shown.

## Runtime Contract

- Scope: Internal Synthetic Test participant writes only.
- Persistence: existing report-back row and revision only.
- Inspection state: in-memory, actor-, workspace-, and category-bound, never stored.
- Owner projection: unchanged and identity-free.
- Regular Trial `/caseproof/trial` report-back-widget behavior is unchanged.

## Evidence Meaning

Answering a report-back choice proves only that this authenticated Internal Synthetic Test participant opened the matching existing surface in this browser session and saved the existing fixed-choice row. Browser automation and Tina-assisted rehearsal remain assisted internal synthetic evidence.

## Closed Boundaries

No PHI, real patient identifier, VA data, new invitation, send, email, upload/storage expansion, public link, real lab exchange, AI/model call, production enablement, deployment, external sharing, or paid/vendor action is introduced.
