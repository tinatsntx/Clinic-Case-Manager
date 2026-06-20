# CaseProof Lab Directory Gate Order Owner Review

Generated: 2026-06-19

Status: owner-review checkpoint only. No approval is recorded in this document. This document records the future approval boundaries and required order for lab-directory implementation work.

## Gate Order Under Review

Future lab-directory implementation must proceed in this order:

1. Schema-only migration.
2. Restore drill count update.
3. Disabled runtime flag scaffolding.
4. Read-only Postgres lab-directory store.
5. Internal read-only backend API routes.
6. Read-only web API client.
7. Read-only web display.
8. Hardening after each runtime slice.

Later steps do not approve earlier steps. Earlier approvals do not automatically approve later steps. Restore-drill count updates and read-only web API client work are ordered dependencies that must be included and verified in their adjacent approved slices unless a later owner-review document adds a separate exact approval phrase for them.

## Required Approval Phrases

Only the five owner-gated implementation phrases below are approved phrase boundaries in this review package. Approval by reference to this document, broad approval to continue, or approval for one phrase does not approve any other phrase.

SQL migration:

```text
Approved: create the schema-only CaseProof migration 019_caseproof_lab_directory.sql for tables caseproof_lab_directory_entries, with no runtime routes, writes, UI, production enablement, or PHI behavior.
```

Runtime flag:

```text
Approved: implement the disabled CaseProof lab directory runtime flag CASEPROOF_LAB_DIRECTORY_ENABLED.
```

Postgres store:

```text
Approved: implement the read-only CaseProof Postgres lab directory store.
```

API routes:

```text
Approved: implement the read-only internal CaseProof lab directory API routes.
```

Web display:

```text
Approved: implement the read-only web CaseProof lab directory display.
```

The restore-drill count update and read-only web API client dependency steps remain non-optional even though this checkpoint does not define separate exact approval phrases for them.

## Owner Checklist

- [ ] Confirm no API before schema and store?
- [ ] Confirm no web display before API and DTO?
- [ ] Confirm no runtime route before disabled flag scaffolding?
- [ ] Confirm no production enablement before production preflight and PHI gates explicitly allow it?
- [ ] Confirm no lab exchange in lab-directory display or API slices?
- [ ] Confirm no writes until a separate write-path plan exists?
- [ ] Confirm no public or no-login links in lab-directory slices?
- [ ] Confirm backend determines account scope, not client query params?
- [ ] Confirm display name is not identity?
- [ ] Confirm `seamlessExchangeEligible` is not approval to send?

## Non-Approval Boundaries

This owner-review package does not approve:

- SQL migration creation;
- restore-drill code changes;
- config parsing or `.env.example` changes;
- production preflight or PHI gate code changes;
- Postgres store implementation;
- backend API routes;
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
