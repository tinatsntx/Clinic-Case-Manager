# CaseProof External Exchange Draft Server Fact-Derivation Contract

Status: pure metadata-only server-owned source-derivation proof. This slice adds
`caseProofExternalExchangeDraftServerFactDerivationContract` after the Slice 128
source-planning contract and before any create-draft route consumes server facts.

The contract is route-unconsumed. It derives compact source facts from existing pure
helpers, but it does not call `evaluateCaseProofExternalExchangeDraftServerFactsContract`,
the pure draft-preparation contract, prepared-draft preflight, `createPreparedDraftIfAbsent`,
or any route write path.

## Derived Source Facts

The contract accepts only backend-owned synthetic inputs: allowed create-draft route policy,
server-derived active account scope, allowed request-body schema proof, strict draft request
metadata, a server-owned case packet, a trusted lab-directory row, a requirement template key,
and strict server draft context.

It derives only these source facts:

- `routingDecision`: derived with `decideCaseProofRouting` from the server-owned active account
  scope, trusted lab-directory entry, case packet, requirement template, route routing ID, and
  server draft ID.
- `packetReview`: derived with `reviewCasePacketWithTemplate` and projected into the compact
  send-contract packet-review shape.
- `verifiedLabLookup`: derived from `mapCaseProofLabDirectoryRow`, `mapLabDirectoryRowToEntry`,
  and `assertLabDirectoryRowTrustedIdentityRules` for CaseProof lab submissions only. Unmanaged
  and in-house handoffs explicitly do not require a verified CaseProof lookup.
- `serverDraftContext`: accepted only through the strict server draft-context schema. This slice
  does not generate draft IDs, idempotency digests, or timestamps.

When every cross-check passes, the result is `status: "server_fact_sources_derived"` with
`serverFactsInputReady: true`. It still reports `serverFactsContractCallAllowed: false`,
`routeConsumerAllowed: false`, `preparationInputReady: false`, `purePreparationContractCallAllowed: false`,
`preparedDraftPreflightAvailable: false`, and `preparedDraftStoreCallAllowed: false`.

## Fail-Closed Rules

The contract blocks missing or invalid route policy, account scope, request schema, strict draft
request body, requirement template, case packet, lab-directory row, trusted lab identity, or
server draft context. It also blocks raw idempotency-key echo by requiring the server digest to
be distinct from the request idempotency key.

Client-supplied source facts are forbidden. Top-level request values such as routing decisions,
packet reviews, verified-lab lookup facts, server-facts results, preparation results, draft stores,
raw payloads, public-link values, attachments, prompts, model outputs, delivery payloads, lab
responses, PHI-shaped fields, dispatch controls, and write controls fail closed.

The source facts are cross-checked so the source account, reviewed packet, target lab-directory
entry, routing decision ID, linked CaseProof account, and server draft context must agree before
`serverFactsInputReady` can be true.

## Boundary

This is not route adoption. `sync-backend/src/routes/caseProofExternalExchange.ts` still does not
import this contract, derive these facts, call the server-facts assembler, call pure preparation,
call prepared-draft preflight, or call `createPreparedDraftIfAbsent`.

This slice adds no route, no writes, no UI, no SQL migration, no Postgres query, no live lookup,
no lab onboarding, no API client, no config flag, no production flag enablement, no POST route
draft persistence, no dispatch, no lab exchange, no status-event write, no lab-acceptance write,
no public/no-login link, no attachment storage, no AI/model call, no pilot start, and no PHI
behavior.

Future route adoption must separately prove backend-only source retrieval, minimized route output,
server-facts assembler adoption, and continued separation from pure preparation, prepared-draft
preflight, store writes, dispatch, lab exchange, public links, attachments, AI, production flag
enablement, and PHI behavior.
