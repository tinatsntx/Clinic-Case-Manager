# CaseProof External Exchange Draft Server Fact-Source Derivation Plan

Status: route-level metadata-only source-plan adoption. This slice now lets the
create-draft parser-proof response consume `caseProofExternalExchangeDraftServerFactSourcesContract`
as a minimized `draftServerFactSources` marker that pins the backend-owned source families
required before the create-draft route may consume the pure server-facts assembler. A later
slice now also wires the pure source-derivation contract into the same route as sanitized
`draftServerFactDerivation` metadata after injected backend source retrieval. Later route slices now add
one sanitized create-draft POST prepared-row persistence proof after server facts, preparation, and
prepared-draft preflight have all passed.

The source-plan contract is consumed only by `sync-backend/src/routes/caseProofExternalExchange.ts`
for valid create-draft parser-proof responses. It still does not call `decideCaseProofRouting`,
`reviewCasePacketWithTemplate`, the approved read-only lab-directory store,
`evaluateCaseProofExternalExchangeDraftServerFactsContract`, the pure draft-preparation contract,
prepared-draft preflight, `createPreparedDraftIfAbsent`, or any route write path. The newer
source-derivation route proof delegates actual derivation to the pure derivation contract and
sanitizes the response; the route itself still does not call those source helper functions or
store lookups directly.

## Source Families

The future route adoption must derive exactly these backend-owned source families before the
server-facts assembler may run:

- `server_routing_decision`: derived by `decideCaseProofRouting` from server-owned active account
  scope, a trusted lab-directory entry, a server-owned case packet, and the selected requirement
  template.
- `packet_review`: derived by `reviewCasePacketWithTemplate` from the server-owned case packet,
  requirement template, account scope, and target-lab posture.
- `verified_lab_lookup`: derived from the approved read-only lab-directory store and trusted
  lab-directory row fields for the active source account and target lab entry.
- `server_draft_context`: server-generated draft context from a prepared draft ID, idempotency digest,
  target lab-directory entry, linked CaseProof account posture, and server timestamps.

All four source families are metadata-only and backend-owned. Client-supplied routing decisions,
packet reviews, verified-lab lookup facts, draft context, account IDs, actor IDs, idempotency
digests, raw payloads, public-link values, attachments, prompts, model outputs, and PHI-shaped
fields are forbidden.

## Current Output

For an allowed create-draft route-policy result, server-derived active account scope, allowed draft
request-body schema result, and strict draft request body, the pure contract returns:

- `status: "server_fact_sources_planned"`;
- four `sourceDerivations` entries in the required source order;
- `backendOwned: true` and `clientProvided: false` for every source;
- all current-route availability, route-consumer, runtime-lookup, write, and PHI fields false;
- `serverFactsContractCallAllowed: false`;
- `routeConsumerAllowed: false`;
- `preparationInputReady: false`;
- every draft persistence, dispatch, lab exchange, status-event write, lab-acceptance write,
  public-link, attachment-storage, AI, route-enable, feature-flag, write, and production-PHI switch
  false.

The result does not include account IDs, user IDs, raw idempotency keys, idempotency digests, packet IDs, routing IDs, lab-directory IDs, draft IDs, persistence rows, PHI-shaped fields, delivery
payloads, public-link values, attachment data, AI prompts, or model outputs.

## Boundary

This is route-level source-plan adoption plus a separate sanitized source-derivation route proof.
The create-draft route may report `draftServerFactDerivation.serverFactsInputReady: true` when an
injected backend source retriever supplies trusted synthetic source objects, but it still passes
`null` for `exchangeSendContractResult` and `serverDraftContext` into draft assembly and does not
consume the server-facts assembler.

This slice adds no direct route source-helper calls, no live lookup, lab onboarding, draft ID
generation, idempotency digest generation, timestamp creation, pure server-facts route call, pure
preparation route call, prepared-draft preflight route call, store write call, dispatch, lab
exchange, status-event write, lab-acceptance write, public link, attachment storage, AI runtime,
production flag enablement, POST route draft persistence, or PHI behavior.

Equivalently, there is no draft ID generation, no idempotency digest generation, no timestamp
creation, no pure preparation route call, and no POST route draft persistence in this route proof.

Future route adoption must separately prove server-facts assembler consumption from those derived
source facts, and then still stop before pure preparation, prepared-draft preflight, store writes,
dispatch, lab exchange, public links, attachments, AI, production flag enablement, and PHI behavior
unless those gates are separately tracked and verified.
