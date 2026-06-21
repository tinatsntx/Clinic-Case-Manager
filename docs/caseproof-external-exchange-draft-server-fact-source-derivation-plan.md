# CaseProof External Exchange Draft Server Fact-Source Derivation Plan

Status: pure metadata-only source-derivation planning contract. This slice adds
`caseProofExternalExchangeDraftServerFactSourcesContract` to pin the backend-owned source
families required before the create-draft route may consume the pure server-facts assembler.

The contract is route-unconsumed. It is exported only for pure platform discoverability and tests.
It does not call `decideCaseProofRouting`, `reviewCasePacketWithTemplate`, the approved read-only
lab-directory store, `evaluateCaseProofExternalExchangeDraftServerFactsContract`, the pure
draft-preparation contract, prepared-draft preflight, `createPreparedDraftIfAbsent`, or any route
write path.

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

This is not route adoption of server fact derivation. The create-draft route still reports the
source facts unavailable through `draftServerFactsReadiness`, and still passes `null` for
`exchangeSendContractResult` and `serverDraftContext` into draft assembly.

This slice adds no route import, route output, live lookup, lab onboarding, draft ID generation,
idempotency digest generation, timestamp creation, pure server-facts route call, pure preparation route call, prepared-draft preflight route call, store write call, dispatch, lab exchange,
status-event write, lab-acceptance write, public link, attachment storage, AI runtime, production
flag enablement, no POST route draft persistence, or PHI behavior.

Future route adoption must separately prove all source facts are derived server-side, cross-checked
against active account scope and the strict draft request body, and then still stop before pure
preparation, prepared-draft preflight, store writes, dispatch, lab exchange, public links,
attachments, AI, production flag enablement, and PHI behavior unless those gates are separately
tracked and verified.
