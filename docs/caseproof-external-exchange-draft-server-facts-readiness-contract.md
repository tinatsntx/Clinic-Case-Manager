# CaseProof External Exchange Draft Server-Facts Readiness Contract

Status: route-level metadata-only draft server-facts readiness proof. This slice adds `caseProofExternalExchangeDraftServerFactsReadinessContract` as the create-draft parser-proof response marker that identifies the real server fact sources required before the route may consume the pure server-facts assembler.

The contract is consumed only by `sync-backend/src/routes/caseProofExternalExchange.ts` for valid create-draft parser-proof responses. It does not call `evaluateCaseProofExternalExchangeDraftServerFactsContract`, the pure draft-preparation contract, prepared-draft preflight, `createPreparedDraftIfAbsent`, or any route write path.

## Output

When route policy, active account scope, and strict draft request-body proof are valid, the route returns a minimized `draftServerFactsReadiness` object with:

- `status: "server_facts_sources_required"`;
- `requiredServerFactSources` containing only source labels: `server_routing_decision`, `packet_review`, `verified_lab_lookup`, and `server_draft_context`;
- all source-availability fields false because the route has not derived those facts yet;
- `serverFactsContractCallAllowed: false`;
- `preparationInputReady: false`;
- every draft persistence, dispatch, lab exchange, status-event write, lab-acceptance write, public-link, attachment-storage, AI, route-enable, feature-flag, write, and production-PHI switch false.

The response does not include account IDs, user IDs, raw idempotency keys, idempotency digests, packet IDs, routing IDs, lab-directory IDs, draft IDs, persistence rows, PHI-shaped fields, delivery payloads, public-link values, attachment data, AI prompts, or model outputs.

## Boundary

This is not route adoption of server facts. The create-draft route still passes `null` for `exchangeSendContractResult` and `serverDraftContext` into draft assembly, so `draftAssembly` continues to report `server_assembly_required` and `preparationInputReady: false`.

`caseProofExternalExchangeDraftServerFactSourcesContract` now records the route-level source-plan adoption proof for those same source families. The create-draft parser-proof route consumes it only as a minimized `draftServerFactSources` object that names `decideCaseProofRouting`, `reviewCasePacketWithTemplate`, the approved read-only lab-directory lookup posture, and server-generated draft context as future backend-owned derivation families while rejecting client-provided facts. It does not derive those facts, call those helpers, perform live lookup, or route-consume the server-facts assembler.

`caseProofExternalExchangeDraftServerFactDerivationContract` now records the pure backend
source-fact derivation proof for those same source families and is consumed only by the
create-draft route as sanitized `draftServerFactDerivation` metadata. It derives compact routing
decision, packet review, verified-lab lookup, and strict server draft-context facts from pure
helpers and trusted synthetic inputs, but its route consumer strips those fact payloads and still
does not route-consume the server-facts assembler, call pure preparation, call prepared-draft
preflight, call `createPreparedDraftIfAbsent`, perform live lookup, or create POST route draft
persistence.

Future route adoption must call the pure server-facts assembler from the derived source facts.
That future slice must keep the route response minimized and still avoid pure preparation,
prepared-draft preflight, store writes, dispatch, lab exchange, status writes, public links,
attachments, AI, production flag enablement, and PHI behavior unless separately tracked and verified.

The intended backend source families are existing pure routing and review contracts (`decideCaseProofRouting` and `reviewCasePacketWithTemplate`), verified lab-directory identity/connection facts from the approved read-only lab-directory store and trusted lab-directory row fields, and server-created draft context values such as draft ID, linked CaseProof account posture, idempotency digest, and timestamps. This slice only names those source families; it does not fetch, assemble, persist, or pass them into the server-facts assembler.
