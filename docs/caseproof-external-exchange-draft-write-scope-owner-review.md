# CaseProof External Exchange Draft Write Scope Owner Review

Generated: 2026-06-21

Status: Review checklist for draft-write scope planning, route-level server-derived draft-write context/readiness only, route-level draft-preparation handoff proof only, route-level draft assembly proof only, the isolated Postgres store create proof, and the narrow create-draft POST route adoption proof. Standing move-forward approval keeps the engineering loop moving; this document is not an idle owner-wait gate and approves only the create-draft POST route adoption proof. It does not approve confirm/cancel route writes, send dispatch, lab exchange, status-event writes, lab acceptance, UI, production flag enablement, or PHI behavior.

## Reviewed Scope

This package defines the boundary for one prepared-draft store write:

- create one metadata-only `prepared` row in `caseproof_external_exchange_drafts`;
- derive row facts from backend auth, exactly one active source-account membership, route policy, route-local parser proof, eligible send non-dispatch result, pure preparation candidate, server draft ID, idempotency-key digest, and server timestamps;
- treat `created_by_account_id` as source-account provenance, not user-level actor provenance;
- keep the first store write synthetic-only unless a later PHI/production slice explicitly changes that posture.

Only the Postgres store-level create proof, metadata-only route readiness, metadata-only route draft-preparation handoff proof, metadata-only route draft assembly proof, sanitized preflight proof, and the create-draft POST route adoption proof are implemented by this package. Confirm/cancel POST draft candidates remain no-write.

## Checklist

- Confirm only the create-draft POST route calls `createPreparedDraftIfAbsent` after sanitized prepared-draft preflight.
- Confirm confirm/cancel POST draft candidates remain no-write.
- Confirm the draft store runtime route use remains limited to the internal GET draft route plus the single create-draft POST route adoption proof.
- Confirm route-level draft-write readiness is metadata-only and does not create a prepared draft candidate.
- Confirm route-level draft-preparation handoff proof is metadata-only.
- Confirm route-level draft assembly proof is metadata-only.
- Confirm the store write scope is limited to `caseproof_external_exchange_drafts`.
- Confirm the store write may create only `prepared` rows at the first implementation gate.
- Confirm confirmation, cancellation, dispatch, lab exchange, status events, lab acceptance, public links, attachment storage, AI, production flag enablement, pilot start, and PHI remain separate gates.
- Confirm raw idempotency keys, raw request bodies, raw payloads, notes, OCR text, patient identifiers, URLs, tokens, files, attachment names, AI prompt/response fields, delivery payloads, lab responses, public-link fields, and free-form PHI are forbidden.
- Confirm duplicate or ambiguous active prepared drafts fail closed.
- Confirm identical idempotent retries return the existing metadata-only prepared draft.
- Confirm same-digest metadata mismatches return a safe conflict without writing, dispatching, or updating terminal rows.
- Confirm later implementation must prove disabled 404-before-parse, query-before-account, active-account-before-parser, body-class mismatch, hostile-body fail-closed behavior, explicit SQL columns, pure mapper reuse, a unique partial index or transaction/lock concurrency strategy, and no operational switches.

## Non-Approval

This review does not approve:

- confirm/cancel route writes;
- broader POST draft write persistence;
- draft confirmation;
- draft cancellation;
- exchange persistence;
- status-event persistence;
- lab-acceptance persistence;
- queue jobs;
- API client methods;
- web UI;
- iOS runtime behavior;
- auth integration changes;
- automatic or manual send dispatch;
- email, SMS, portal, webhook, or EDI sends;
- public/no-login links;
- upload, download, preview, or storage;
- AI/model calls;
- production migration execution;
- production flag enablement;
- owner-approved true window;
- pilot start;
- PHI behavior.
