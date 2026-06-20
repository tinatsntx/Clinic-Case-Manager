# CaseProof Lab Directory Acceptance Smoke Owner Review

Generated: 2026-06-19

Status: owner-review checkpoint only. No approval is recorded in this document. This review package covers only the future synthetic acceptance smoke checks for the lab-directory ladder.

## Scope Under Review

A future approved slice may implement synthetic acceptance smoke checks for:

1. Schema proof.
2. Restore-drill proof.
3. Disabled flag proof.
4. Postgres store proof.
5. Internal API proof.
6. Web client proof.
7. Settings web display proof.
8. Hardening proof.

The checks must use only synthetic doctor-office, dental-lab, unmanaged-lab, verified CaseProof lab, and in-house lab fixtures. They must not use real lab names, real patient names, real doctor names, PHI, production data, screenshots, credentialed URLs, raw row payloads, OCR, AI output, or case packet contents.

## Required Future Approval Phrase

Future smoke-check implementation is blocked until Tina provides this exact phrase:

```text
Approved: implement the synthetic CaseProof lab directory acceptance smoke checks.
```

This phrase approves only synthetic test/smoke checks. The smoke plan does not approve implementation by itself, and the phrase above does not approve production enablement or runtime feature expansion.

## Existing Implementation Approval Phrases Still Required

The acceptance smoke package references, but does not replace, the existing implementation gates:

```text
Approved: create the schema-only CaseProof migration 019_caseproof_lab_directory.sql for tables caseproof_lab_directory_entries, with no runtime routes, writes, UI, production enablement, or PHI behavior.
```

```text
Approved: implement the disabled CaseProof lab directory runtime flag CASEPROOF_LAB_DIRECTORY_ENABLED.
```

```text
Approved: implement the read-only CaseProof Postgres lab directory store.
```

```text
Approved: implement the read-only internal CaseProof lab directory API routes.
```

```text
Approved: implement the read-only web CaseProof lab directory display.
```

Approval by reference to this document, broad approval to continue, or approval for smoke checks does not approve any implementation phrase above.

## Owner Checklist

- [ ] Approve synthetic acceptance smoke checks only?
- [ ] Confirm all examples are obviously synthetic?
- [ ] Confirm no production flag enablement?
- [ ] Confirm no real PHI, case payloads, OCR text, or AI output?
- [ ] Confirm no writes, lab exchange, public/no-login links, uploads/storage, or send behavior?
- [ ] Confirm disabled routes must 404 before auth?
- [ ] Confirm web client checks forbid accountId/userId arguments, query params, and request bodies?
- [ ] Confirm UI checks forbid account IDs, raw DB rows, send/create/invite/verify buttons, and PHI?
- [ ] Confirm production preflight and PHI gates remain false-required?

## Non-Approval Boundaries

This owner-review package does not approve:

- SQL migrations;
- database schema changes;
- restore-drill code;
- config parsing;
- `.env.example` entries;
- production preflight code;
- PHI gate code;
- Postgres store implementation;
- backend routes;
- route registration;
- service wiring;
- web API client methods;
- UI;
- auth behavior changes;
- runtime reads or writes;
- seeds;
- production flag enablement;
- public or no-login links;
- lab exchange;
- uploads/storage;
- AI/model calls;
- case packet, missing-info, or routing-decision tables;
- PHI behavior.
