# CaseProof External Exchange Draft Server-Facts Contract

Status: pure metadata-only draft server-facts proof. This slice adds `caseProofExternalExchangeDraftServerFactsContract` as a pure contract for assembling server-derived external exchange/send contract-result facts and metadata-only server draft-context facts for a future create-draft preparation slice.

This contract is imported only by the external-exchange route for sanitized metadata assembly. The create-draft POST parser proof may now feed internal server facts to sanitized draft preparation, sanitized prepared-draft preflight, and one sanitized create-draft POST prepared-row persistence proof. It still stops before dispatch, lab exchange, status-event write, lab-acceptance write, public/no-login link, attachment storage, AI/model call, production flag enablement, pilot start, or PHI behavior.

Operational boundary: only the later create-draft POST route may call `createPreparedDraftIfAbsent` after sanitized prepared-draft preflight; no prepared-draft preflight write path is introduced by this contract itself, and this contract itself introduces no store write call.

## Inputs

The contract accepts only already-derived, synthetic, metadata-only facts:

- allowed create-draft route policy;
- server-derived active source account scope;
- allowed metadata-only draft request-body schema result and strict draft request body;
- existing external exchange/send gate inputs: routing decision, packet review, optional verified-lab lookup, human review confirmation, staff confirmation, standing permission, VA owner gate, and idempotency;
- server draft context with `draftId`, `targetLabDirectoryEntryId`, `linkedCaseProofAccountId`, `idempotencyKeyDigest`, `synthetic`, `createdAt`, and `updatedAt`.

The contract calls only the existing pure `evaluateCaseProofExternalExchangeSendContract` and validates the supplied server draft context. It does not call the pure draft-preparation contract, prepared-draft preflight, Postgres store, routes, services, DB, network, delivery provider, upload/storage path, AI runtime, or production gates.

## Output

When all facts are consistent, the contract returns:

- `status: "server_facts_ready"`;
- a strict `exchangeSendContractResult` from the pure non-dispatch send contract;
- a strict `serverDraftContext`;
- `preparationInputFactsAvailable: true`;
- all operational switches false, including draft write persistence, dispatch, lab exchange, status-event write, lab-acceptance write, public link, attachment storage, AI runtime, route enablement, feature flag enablement, and production PHI entry.

The result never includes the raw idempotency key. The `idempotencyKeyDigest` must be server-derived and different from the raw request key. CaseProof actions require a verified active lab lookup and linked CaseProof account. Unmanaged and in-house draft handoffs require no linked CaseProof account.

## Fail-Closed Rules

The contract blocks when any of these facts are missing or inconsistent:

- route policy is not an allowed create-draft POST metadata-only route;
- active account scope is invalid, below operator role, or not a source account kind;
- request-body schema or strict draft body is not accepted;
- action class is not draft-preparable;
- send contract result is not eligible;
- server draft context is missing, non-synthetic, has invalid timestamps, echoes the raw idempotency key, or has unexpected fields;
- action class, delivery channel, account scope, target lab, lab-directory entry, linked CaseProof account, or verified-lab lookup facts do not agree;
- PHI-shaped, raw payload, public-link, attachment, AI, delivery, credential, or write-control fields appear anywhere in the input.

## Runtime Boundary

`caseproofExternalExchangeDraftServerFactsBoundary.test.ts` proves this contract remains pure and consumed only by the external-exchange route for sanitized metadata before the later `draftWrite` proof. It is exported through the platform barrel for discoverability.

Future operational exchange adoption must be a separate tracked slice with real server routing, packet-review, verified-lab lookup, and draft-context facts. That future slice must keep the route response minimized and must not expose account IDs, raw idempotency keys, packet/routing/lab identifiers, drafts, persistence data, PHI, or operational delivery details.
