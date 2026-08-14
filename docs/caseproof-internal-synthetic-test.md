# CaseProof Internal Synthetic Test

Updated: 2026-08-13

## Current Observation Record Milestone

The owner-only observation record is the next bounded milestone after the visible trial journey. It may be created only when an accepted separate participant has completed `Setup -> Review -> Report-Back -> Readout` and the evaluation receipt exists. The owner records fixed friction categories only under participant-controlled-browser, visible-guidance, synthetic-only conditions. The write is bound to the current Report-Back revision with `If-Match`, exact retries are immutable/idempotent, and reset deletes the record. See `docs/caseproof-internal-synthetic-observation-record.md` for the canonical record contract. This remains internal facilitated usability evidence, not independent human or outside-lab validation.

## Purpose

The Internal Synthetic Test lets Tina prepare a bounded CaseProof usability session for another dental user from the web app, without terminal use. It is runnable product capability for internal rehearsal only. It is not outside-lab validation, independent-human proof, hosted admission, production readiness, or clinical evidence.

## Visible Workflow

1. Open CaseProof and choose **Run Internal Synthetic Test**.
2. The owner follows exactly one primary action at a time: prepare or resume the workspace, review the fixed tester setup, create and copy the one-time code, wait for or refresh the tester stage, review the bounded Readout, or recover stale state.
3. The tester joins from a separate authenticated browser with the manual code and follows **Setup -> Review -> Report-Back -> Readout**.
4. The owner sees only the minimized stage and bounded fixed-choice result. Participant identity, actor IDs, detailed checkpoint activity, claim codes, and free text are not returned by the owner status API.
5. The owner resets the workspace after the session. Reset retires access and invalidates the code.

The server derives `not_prepared`, `ready_for_tester`, `joined`, `setup`, `review`, `report_back`, or `readout` inside one repeatable-read, read-only transaction. Duplicate, contradictory, cross-workspace, non-monotonic, or incomplete state fails closed. The compatibility `participantStatus` field remains present.

## Privacy And Concurrency Contract

- Raw codes are memory-only and disappear on reload, identity change, reset, or replacement. Only a hash is stored.
- Pino redacts direct and nested `claimCode` request/response shapes. Browser debug output never prints raw errors, URLs, tokens, or codes.
- Production-store Postgres rehearsal covers concurrent claims, claim versus reset, and replacement versus claim. Each race must end in one valid terminal state with no dangling active membership, reusable code, or progress residue.
- Browser proof uses owner and participant contexts at desktop, 390px, and 320px without retained screenshots, traces, videos, HAR files, or code-bearing logs.

## Closed Boundaries

Only synthetic data is allowed. PHI, real patient or VA information, production enablement or deployment, sending, email delivery, uploads or storage expansion, public links, real lab exchange, real-case AI, diagnostic or clinical behavior, external data sharing, and paid or vendor actions remain closed.

Automation, Tina-assisted rehearsal, and local browser proof must always be labeled as such. Only an actually observed unfamiliar human session may produce human observations, and those observations must never be fabricated or upgraded into independent outside-lab validation.

## Next Gate

Provider-neutral OIDC admission and restricted-ingress preflight are published at commit `5fdc354f` with exact-SHA CI run `31765896923`. The current local blocker is admission-compatible hosted acceptance: protected external OIDC post-login sessions, no hosted `/synthetic-oidc` bootstrap, and truthful evidence labeling. Provider configuration, paid services, deployment, ingress changes, interactive provider-login proof, and outside-lab validation remain separate action boundaries.
