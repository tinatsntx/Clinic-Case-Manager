# CaseProof External Exchange Draft Assembly Contract

Generated: 2026-06-21

Status: route-level draft assembly proof only. Valid create-draft parser-proof responses may include a minimized `draftAssembly` object after route policy, server-derived active account scope, strict metadata-only draft request-body proof, and before any route calls the pure preparation contract, prepared-draft preflight, or store write method.

## Boundary

`caseProofExternalExchangeDraftAssemblyContract` validates the last metadata-only handoff boundary before a future preparation slice. It can recognize when an eligible external exchange/send contract result and server-derived draft context are present. Slice 126 adds a pure route-unconsumed server-facts contract that can assemble those facts from already-derived server inputs, but the current create-draft route still passes both as unavailable and returns `server_assembly_required`.

The current route response:

- confirms the route has server-derived active account scope;
- confirms the strict draft request body was accepted;
- reports that the exchange/send contract result and server draft context are still unavailable at the route;
- reports that preparation input is not ready;
- calls no pure preparation contract;
- calls no prepared-draft preflight contract;
- calls no `createPreparedDraftIfAbsent` store method.

## Non-Scope

This proof adds no POST route draft persistence, dispatch, lab exchange, status-event write, lab-acceptance write, public/no-login link, attachment storage, AI/model call, pilot start, production flag enablement, or PHI behavior.

Future route adoption may consume real server-derived exchange/send result and draft context facts in a separately verified slice. That later slice must still prove no raw idempotency keys, client account fields, request bodies, payloads, notes, OCR text, files, public URLs, AI prompts/responses, delivery payloads, lab responses, or PHI-shaped fields enter route responses, logs, docs, tests, or persisted draft rows.
