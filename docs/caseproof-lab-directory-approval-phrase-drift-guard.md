# CaseProof Lab Directory Approval Phrase Drift Guard

Generated: 2026-06-19

Status: docs/static guard only. This slice does not add SQL migrations, database schema changes, restore-drill code, config parsing, `.env.example` entries, production preflight code, PHI gate code, Postgres store implementation, backend routes, route registration, service wiring, web API client methods, UI, auth behavior changes, runtime reads or writes, seed data, production flag enablement, public or no-login links, lab exchange, uploads or storage, AI/model calls, case packet tables, missing-info tables, routing-decision tables, or PHI behavior.

## Purpose

This guard prevents future agents from creating near-miss CaseProof lab-directory approval phrases. The implementation handoff remains the source of truth, and every executable `Approved:` phrase in lab-directory docs must match one of the canonical phrases below exactly.

Tina's standing approval now unlocks continued movement without waiting on new exact phrases. These canonical phrases remain audit anchors so future agents do not invent near-miss historical approval text or blur the boundaries of already-landed slices.

## Canonical Approval Phrases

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

```text
Approved: implement the synthetic CaseProof lab directory acceptance smoke checks.
```

## Drift Rules

- Do not restate a phrase with missing words, changed order, renamed resources, singular/plural changes, or different punctuation.
- Do not treat checklist prompts that start with `Approve` as implementation approval.
- Do not rewrite historical approval phrases with missing words, changed punctuation, or near-miss variants.
- Do not infer production enablement, writes, lab exchange, public/no-login links, uploads/storage, AI/model calls, or PHI behavior from synthetic smoke-check approval or docs/static guard slices.
- If a future SQL migration filename or table name changes, update every canonical SQL phrase in one documented cleanup before implementation.

## Static Guard

`sync-backend/tests/caseproofLabDirectoryApprovalPhraseDriftDocs.test.ts` proves this guard exists, the six canonical phrases remain recorded in their owner-review or plan docs, every lab-directory `Approved:` phrase is canonical, the implementation handoff references this guard, and the test remains side-effect-free.
