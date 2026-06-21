# CaseProof External Exchange Request Body Schema Owner Review

Generated: 2026-06-21

Status: Review checklist only for docs/static request-body schema planning. Tina's standing approval keeps the engineering loop moving; this document is not an idle owner-wait gate and does not approve runtime behavior beyond the current route-local parser proof, POST draft writes, send dispatch, lab exchange, status events, lab acceptance, UI, production flag enablement, or PHI behavior.

## Reviewed Scope

This package records future metadata-only body schema labels for:

- draft preparation;
- staff confirmation metadata;
- cancellation metadata;
- no-body draft reads.

The current runtime permits only route-local parser proof for enabled synthetic POST bodies after auth, role, no-query, exactly-one-active-membership, and route-policy gates. No API client, UI, draft-write table behavior, queue, write store, delivery integration, production flag enablement, or PHI behavior is added by this planning slice.

## Checklist

- Confirm the future schemas are strict allowlists, not open JSON bags.
- Confirm client-supplied account, actor, role, membership, lab, linked account, and permission fields fail closed.
- Confirm draft preparation accepts only controlled action class, delivery channel, reviewed packet ID, routing decision ID/version, packet-review version, lab-directory entry ID, idempotency key, `prepare_draft_only`, and optional display version.
- Confirm staff confirmation records only `confirm_draft_only` metadata and never dispatches.
- Confirm cancellation records only controlled cancellation metadata and never writes lab acceptance or status events.
- Confirm no patient identifiers, notes, OCR text, images, files, attachments, URLs, tokens, prompts, model responses, delivery payloads, lab responses, or free-form PHI are accepted.
- Confirm disabled `404` before body parsing remains mandatory while the external-exchange flag is false.
- Confirm later behavior beyond the route-local parser proof requires a separately scoped slice.

## Non-Approval

This review does not approve:

- TypeScript schema implementation;
- route body behavior beyond the current parser proof;
- route consumers;
- API client methods;
- web UI;
- iOS runtime behavior;
- draft write persistence;
- exchange persistence;
- status-event persistence;
- audit-row writes;
- queue jobs;
- delivery-channel integrations;
- email, SMS, portal, webhook, or EDI sends;
- lab acceptance or hold writes;
- missing-info sends;
- public/no-login links;
- upload, download, preview, or storage;
- AI/model calls;
- production flag enablement;
- owner-approved true window;
- pilot start;
- PHI behavior.
