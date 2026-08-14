# CaseProof Facilitated Session Context

Updated: 2026-08-14

## Purpose

Every new Internal Synthetic Observation Record must classify the session with one fixed owner-only value:

- `unfamiliar_dental_tester_observed`: the owner observed an unfamiliar dental tester controlling the separate browser through the visible Join-to-Readout workflow.
- `assisted_rehearsal`: Tina, automation, or another helper assisted preparation or the browser journey.

This context records how the internal synthetic session was facilitated. It does not verify participant identity, unfamiliarity, comprehension, independent completion, or absence of coaching. It never counts as outside-lab validation.

## Storage And API Contract

New observations use `observationVersion: 2` and require exactly one allowed context value. Version 1 observations are read as `not_recorded`; `not_recorded` is legacy display state and is rejected on new writes. Exact retries include the context in their immutable comparison, while changed, missing, invalid, stale, duplicate, contradictory, or cross-workspace state fails closed.

The context is owner-only. It contains no participant identity, actor ID, claim code, contact detail, URL, screenshot, browser fingerprint, free text, patient data, or PHI. A follow-up retest inherits the source observation context unchanged and cannot reclassify the evidence.

Automation and API/browser smoke must use `assisted_rehearsal`. An actual owner may choose `unfamiliar_dental_tester_observed` only from a genuinely observed participant-controlled session. Both values retain the fixed posture: identity `not_proven`, outside-lab validation `not_claimed`, approval `not_granted`, production `closed`, and PHI `excluded`.

## Closed Boundaries

This capability adds no production migration approval, deployment, PHI, sending, email delivery, uploads or storage expansion, public links, real lab exchange, real-case AI, clinical behavior, VA or external data sharing, provider configuration, paid service, or vendor action.
