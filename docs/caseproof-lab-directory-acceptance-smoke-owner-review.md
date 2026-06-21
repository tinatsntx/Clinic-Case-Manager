# CaseProof Lab Directory Acceptance Smoke Owner Review

Generated: 2026-06-19

Status: standing approval recorded and synthetic smoke checks implemented as test-only proof in `sync-backend/tests/caseproofLabDirectoryAcceptanceSmoke.test.ts`. Tina has given Codex full approval to keep moving, including runtime behavior, so this review package must not block implementation waiting for a future exact phrase. It covers only the synthetic acceptance smoke checks for the lab-directory ladder.

## Scope Under Review

The standing-approved synthetic acceptance smoke checks cover:

1. Schema proof.
2. Restore-drill proof.
3. Disabled flag proof.
4. Postgres store proof.
5. Internal API proof.
6. Web client proof.
7. Settings web display proof.
8. Hardening proof.

The checks must use only synthetic doctor-office, dental-lab, unmanaged-lab, verified CaseProof lab, and in-house lab fixtures. They must not use real lab names, real patient names, real doctor names, PHI, production data, screenshots, credentialed URLs, raw row payloads, OCR, AI output, or case packet contents.

## Standing Approval

Standing approval is recorded for this implementation scope:

```text
Approved: implement the synthetic CaseProof lab directory acceptance smoke checks.
```

This approval covers only synthetic test/smoke checks. It does not approve production enablement, writes, lab exchange, public/no-login links, uploads/storage, AI/model calls, PHI behavior, or runtime feature expansion beyond the already-approved read-only route/display path.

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

The implementation phrases above are historical audit anchors for already-landed layers. Standing approval supersedes exact-phrase waiting, while keeping each future layer separated, tested, and evidence-backed.

## Owner Checklist

- [x] Standing approval recorded for synthetic acceptance smoke checks only.
- [x] Test-only smoke proof implemented in `sync-backend/tests/caseproofLabDirectoryAcceptanceSmoke.test.ts`.
- [ ] Confirm all examples are obviously synthetic?
- [ ] Confirm no production flag enablement?
- [ ] Confirm no real PHI, case payloads, OCR text, or AI output?
- [ ] Confirm no writes, lab exchange, public/no-login links, uploads/storage, or send behavior?
- [ ] Confirm disabled routes must 404 before auth?
- [ ] Confirm web client checks forbid accountId/userId arguments, query params, and request bodies?
- [ ] Confirm UI checks forbid account IDs, raw DB rows, send/create/invite/verify buttons, and PHI?
- [ ] Confirm production preflight and PHI gates remain false-required?

## Non-Approval Boundaries

This owner-review package does not expand the smoke-check slice to include:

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
