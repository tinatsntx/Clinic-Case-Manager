# CaseProof Lab Directory Feature Flag Owner Review

Generated: 2026-06-19

Status: owner-review checkpoint only. No approval is recorded in this document. This document records the approval boundary for future disabled runtime flag scaffolding for `CASEPROOF_LAB_DIRECTORY_ENABLED`.

## Future Slice Under Review

The future slice would add the disabled backend runtime flag:

```text
CASEPROOF_LAB_DIRECTORY_ENABLED=false
```

The flag would default false, be documented in `.env.example`, and be required false by production preflight and PHI gate checks. It would not implement SQL migrations, Postgres store methods, backend API routes, web API client methods, web UI, lab exchange, writes, production flag enablement, or PHI behavior.

## Owner Checklist

- [ ] Approve adding `CASEPROOF_LAB_DIRECTORY_ENABLED` to backend config?
- [ ] Confirm default false?
- [ ] Confirm production preflight and PHI gate require false?
- [ ] Confirm no route implementation in the flag slice?
- [ ] Confirm no web client or UI implementation in the flag slice?
- [ ] Confirm no SQL migration or Postgres store implementation?
- [ ] Confirm no production flag enablement?
- [ ] Confirm no lab exchange, writes, uploads/storage, AI/model calls, or PHI behavior?

## Required Future Approval Phrase

Future implementation is blocked until Tina says exactly:

```text
Approved: implement the disabled CaseProof lab directory runtime flag CASEPROOF_LAB_DIRECTORY_ENABLED.
```

Approval by reference to this document, a checkbox, or a broad "continue" message is not enough for implementation.

## Separate Blockers

This owner-review package does not approve:

- SQL migration `019_caseproof_lab_directory.sql`;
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
