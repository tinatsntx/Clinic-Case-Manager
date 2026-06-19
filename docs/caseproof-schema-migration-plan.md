# CaseProof Schema Migration Plan

Generated: 2026-06-18
Updated: 2026-06-19

Status: Phase 1 schema-only account SQL exists as `018_caseproof_accounts.sql`, and the disabled `CASEPROOF_ACCOUNTS_ENABLED` config/preflight/PHI-gate guard exists. The Phase 2 lab directory readiness package records the future `019_caseproof_lab_directory.sql` owner gate without creating SQL. No storage seam, seed, route, runtime read/write, or production behavior is created by this document.

Current contract: `docs/caseproof-account-persistence-contract.md` maps the row contracts to phases and explicitly states that registry order is not migration order. Phase 1 created only `accounts` and `account_memberships` in the approved SQL slice.

## Migration Order

Only Phase 1 schema-only account persistence is started. Every later phase remains **not started**.

| Phase | Planned scope | Required before phase starts | Must remain disabled after phase |
|---:|---|---|---|
| 1 | Schema-only account tables | Complete as `018_caseproof_accounts.sql`; account persistence plan reviewed; account kind and membership role constraints agreed. | No account switching, runtime reads, runtime writes, or production data entry. |
| 2 | Schema-only lab directory tables | Account tables exist in schema-only form; `docs/caseproof-lab-directory-migration-readiness.md` and `docs/caseproof-lab-directory-migration-owner-review.md` document the future `019_caseproof_lab_directory.sql` / `caseproof_lab_directory_entries` approval gate. | No real lab lookup, onboarding, exchange, or public directory. |
| 3 | Schema-only case packet projection tables | Packet PHI sensitivity and exclusions reviewed. | No packet generation route, send flow, or attachment storage. |
| 4 | Schema-only requirement and draft tables | Requirement templates and missing-info draft review boundaries reviewed. | No automatic draft send, public link, or lab response route. |
| 5 | Route gates still 404 | Future route contract reviewed; default disabled behavior defined before body parsing. | Routes return 404 unless an approved later slice changes them. |
| 6 | Synthetic seed only | Synthetic fixtures reviewed and clearly marked. | No production data seeding and no real lab onboarding. |
| 7 | Restore drill updated | Backup/restore count checks documented for new tables. | Restore drill records counts only, not PHI contents. |
| 8 | Production preflight and PHI gate updated | Required-false flags and owner approval variables reviewed. | New runtime flags remain false unless owner approval scope is recorded. |
| 9 | Production migration execution gate | One-off deploy-window policy, `RUN_MIGRATIONS_ON_START=false` steady state, restore-drill count checks, rollback procedure, and explicit production approval reviewed. | No production migration runs outside the approved window. |
| 10 | Owner approval before enablement | Owner/business/compliance GO recorded for exact account, backend, data type, and time window. | No enablement outside that scope. |

## Migration Design Rules

- Prefer additive, schema-only migrations before route wiring.
- Add constraints that make account scope, synthetic status, and connection state explicit.
- Avoid `SELECT *` in future mappers; use explicit approved columns.
- Keep rollback practical: new tables should be droppable before enablement, and later destructive changes need a separate plan.
- Keep restore-drill changes metadata-only: table counts and migration presence, not row payload dumps.
- Every new CaseProof table or storage class must be added to restore-drill count checks before enablement. Verification should cover counts, migrations, audit rows, soft deletes where present, RPO/RTO impact, and rollback path without dumping row payloads.

## Production Migration Execution Checklist (Future)

Before any CaseProof schema-only migration runs against a production PHI database, `docs/caseproof-production-migration-execution-plan.md` must be reviewed and a separate migration runbook or slice must record:

- exact migration IDs and filenames;
- target environment and database class;
- backup/snapshot proof before the window;
- restore-drill or restore-snapshot proof appropriate for the environment;
- pre-window commands and expected PASS results;
- post-window commands and expected PASS results;
- abort criteria and rollback procedure;
- approving owner;
- rollback owner;
- support owner;
- approved start/end window;
- acknowledgement variables required by the existing migration gate pattern, including `ALLOW_AUTO_MIGRATIONS` and `PHI_AUTO_MIGRATIONS_APPROVED_FOR_THIS_DEPLOY` when applicable;
- proof that `RUN_MIGRATIONS_ON_START=false` and automatic migration approval variables are cleared after the window.

Schema-only does not mean risk-free. A production migration still requires approval even when no route or UI is enabled.

## Pre-Route Acceptance Criteria

Before any CaseProof runtime route can be implemented:

1. The route's owning account scope is documented.
2. Disabled behavior is defined as 404 before parsing sensitive body data.
3. Role requirements are documented.
4. Audit action names are metadata-only.
5. Production preflight and PHI gate expectations are documented.
6. Tests are planned for disabled behavior, malformed and oversized disabled requests, account mismatch, demo/production separation, audit/log non-echo, validation-error non-echo, and PHI non-echo.

Before any route is registered, a route manifest must name the exact method, path, body class, required role, account scope, and disabled tests for malformed, oversized, multipart, AI, or attachment-shaped requests.

## Explicit Non-Goals

This plan does not approve later migrations, does not create feature flags, and does not enable any route, storage write, lab exchange, public link, attachment handling, AI execution, or production PHI behavior.
