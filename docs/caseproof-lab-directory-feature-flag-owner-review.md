# CaseProof Lab Directory Feature Flag Owner Review

Generated: 2026-06-19

Status: approved flag scaffold recorded. Tina approved the exact flag-scaffold phrase on 2026-06-20. This document records the approval boundary for disabled runtime flag scaffolding for `CASEPROOF_LAB_DIRECTORY_ENABLED`.

## Approved Slice

The approved slice adds the disabled backend runtime flag:

```text
CASEPROOF_LAB_DIRECTORY_ENABLED=false
```

The flag defaults false, is documented in `.env.example`, and is required false by production preflight and PHI gate checks. It does not implement Postgres store methods, backend API routes, web API client methods, web UI, lab exchange, writes, production flag enablement, or PHI behavior.

## Owner Checklist

- [x] Approve adding `CASEPROOF_LAB_DIRECTORY_ENABLED` to backend config?
- [x] Confirm default false?
- [x] Confirm production preflight and PHI gate require false?
- [x] Confirm no route implementation in the flag slice?
- [x] Confirm no web client or UI implementation in the flag slice?
- [x] Confirm no Postgres store implementation in the flag slice?
- [x] Confirm no production flag enablement?
- [x] Confirm no lab exchange, writes, uploads/storage, AI/model calls, or PHI behavior?

## Used Approval Phrase

Implementation was unlocked when Tina said exactly:

```text
Approved: implement the disabled CaseProof lab directory runtime flag CASEPROOF_LAB_DIRECTORY_ENABLED.
```

Approval by reference to this document, a checkbox, or a broad "continue" message is not enough for other implementation layers.

## Separate Blockers

This owner-review package does not approve:

- Postgres lab-directory store implementation;
- backend lab-directory API route implementation;
- web API client method implementation;
- web display/UI implementation;
- runtime route registration;
- account switching or active-account persistence;
- auth integration changes;
- create, update, delete, invite, verify, send, or exchange behavior;
- production flag enablement;
- public or no-login links;
- uploads/storage;
- AI/model calls;
- case packet, missing-info, or routing-decision tables;
- PHI behavior.

Those remain separate approval gates.
