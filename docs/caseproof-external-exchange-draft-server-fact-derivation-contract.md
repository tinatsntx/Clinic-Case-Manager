# CaseProof External Exchange Draft Server Fact-Derivation Contract

Status: pure metadata-only server-owned source-derivation proof with a single
sanitized route consumer. This is the single route consumer for source derivation and a
sanitized `draftServerFactDerivation` response proof. This slice adds
`caseProofExternalExchangeDraftServerFactDerivationContract` after the Slice 128
source-planning contract and wires it only into the create-draft parser-proof route
as minimized `draftServerFactDerivation` metadata before any route consumes server facts.

The contract derives compact source facts from existing pure helpers. The route may call
the contract only after backend-owned source objects have been supplied by an injected
source retriever, and the route response strips the derived fact payloads. Neither the
contract nor its route consumer calls `evaluateCaseProofExternalExchangeDraftServerFactsContract`,
the pure draft-preparation contract, prepared-draft preflight, `createPreparedDraftIfAbsent`,
or any route write path.

In short, this route proof does not call `evaluateCaseProofExternalExchangeDraftServerFactsContract`.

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

This is sanitized route adoption of source derivation only. `sync-backend/src/routes/caseProofExternalExchange.ts`
imports this contract and may return `draftServerFactDerivation`, but it does not call
`decideCaseProofRouting`, `reviewCasePacketWithTemplate`, `mapCaseProofLabDirectoryRow`,
`assertLabDirectoryRowTrustedIdentityRules`, any lab-directory store lookup, the server-facts
assembler, pure preparation, prepared-draft preflight, or `createPreparedDraftIfAbsent`.

This slice adds no new route, no writes, no UI, no SQL migration, no Postgres query, no live lookup,
no lab onboarding, no API client, no config flag, no production flag enablement, no POST route
draft persistence, no dispatch, no lab exchange, no status-event write, no lab-acceptance write,
no public/no-login link, no attachment storage, no AI/model call, no pilot start, and no PHI
behavior.

Future route adoption must separately prove server-facts assembler adoption and continued
separation from pure preparation, prepared-draft preflight, store writes, dispatch, lab exchange,
public links, attachments, AI, production flag enablement, and PHI behavior.
