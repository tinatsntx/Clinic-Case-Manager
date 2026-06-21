# CaseProof External Exchange Draft Write Scope Owner Review

Generated: 2026-06-21

Status: Review checklist only for docs/static draft-write scope planning. Standing move-forward approval keeps the engineering loop moving, but it is not first-write approval by itself; this document is not an idle owner-wait gate and does not approve runtime writes, POST route adoption, send dispatch, lab exchange, status-event writes, lab acceptance, UI, production flag enablement, or PHI behavior.

## Reviewed Scope

This package defines the future boundary for one possible prepared-draft write:

- create one metadata-only `prepared` row in `caseproof_external_exchange_drafts`;
- derive row facts from backend auth, exactly one active source-account membership, route policy, route-local parser proof, eligible send non-dispatch result, pure preparation candidate, server draft ID, idempotency-key digest, and server timestamps;
- treat `created_by_account_id` as source-account provenance, not user-level actor provenance;
- keep the first future write synthetic-only unless a later PHI/production slice explicitly changes that posture.

No write is implemented by this review package.

## Checklist

- Confirm the current runtime remains no-write for POST draft candidates.
- Confirm the read-only draft store remains read-only and used only by the internal GET draft route.
- Confirm the future write scope is limited to `caseproof_external_exchange_drafts`.
- Confirm the future write may create only `prepared` rows at the first implementation gate.
- Confirm confirmation, cancellation, dispatch, lab exchange, status events, lab acceptance, public links, attachment storage, AI, production flag enablement, pilot start, and PHI remain separate gates.
- Confirm raw idempotency keys, raw request bodies, raw payloads, notes, OCR text, patient identifiers, URLs, tokens, files, attachment names, AI prompt/response fields, delivery payloads, lab responses, public-link fields, and free-form PHI are forbidden.
- Confirm duplicate or ambiguous active prepared drafts fail closed.
- Confirm identical idempotent retries return the existing metadata-only prepared draft or a documented no-op response.
- Confirm same-digest metadata mismatches return a safe conflict without writing, dispatching, or updating terminal rows.
- Confirm later implementation must prove disabled 404-before-parse, query-before-account, active-account-before-parser, body-class mismatch, hostile-body fail-closed behavior, explicit SQL columns, pure mapper reuse, a unique partial index or transaction/lock concurrency strategy, and no operational switches.

## Non-Approval

This review does not approve:

- TypeScript store write methods;
- route adoption of the pure preparation contract;
- POST draft write persistence;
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
