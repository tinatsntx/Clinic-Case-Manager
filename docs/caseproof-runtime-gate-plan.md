# CaseProof Runtime Gate Plan

Generated: 2026-06-18

Status: planning only. No CaseProof runtime routes, migrations, UI, auth changes, feature flags, public links, sending, uploads, storage, AI execution, lab lookup, verified-lab onboarding, or production PHI behavior are enabled by this document.

## Purpose

The pure CaseProof platform contracts are complete enough to describe future behavior, but runtime work needs separate gates before it can touch account persistence, schema, routing, public links, attachments, AI review, or PHI-bearing workflows.

This plan defines the next ladder and the evidence required before each step can start.

## Runtime Gate Ladder

Every item below is **not started**.

| Order | Gate | Status | Required evidence before implementation | Blocks |
|---:|---|---|---|---|
| 1 | Account isolation persistence design | Not started | `docs/caseproof-account-persistence-plan.md` reviewed; VA/commercial/demo/lab separation documented. | Account tables, memberships, scoped runtime reads/writes. |
| 2 | Auth and account-scoped authorization design | Not started | OIDC claim mapping, membership/role matrix, spoofed-header rejection, platform-admin scope, and account-scoped authorization documented. | Any runtime route, web view, or platform-admin surface. |
| 3 | Schema-only migration design | Not started | `docs/caseproof-schema-migration-plan.md` reviewed; rollback and restore-drill impacts documented. | SQL migrations, storage seams, seeds. |
| 4 | Production migration execution design | Not started | One-off deploy-window policy, steady-state `RUN_MIGRATIONS_ON_START=false`, restore-drill count checks, rollback, and explicit production approval documented. | Any production migration run. |
| 5 | Feature-flag and config design | Not started | Tentative flags named in docs only; owner-approved naming and default-false behavior agreed. | Any config parsing or runtime flag checks. |
| 6 | Production preflight additions | Not started | `docs/caseproof-production-gates-plan.md` reviewed; required-false policy documented. | Production preflight code changes. |
| 7 | PHI gate additions | Not started | PHI gate policy reviewed; no owner PHI GO assumed. | PHI production gate code changes. |
| 8 | Route manifest and disabled-route proof | Not started | Exact method/path/body class, role, account scope, and disabled 404-before-parse tests documented for every route. | Any backend route registration. |
| 9 | Verified-lab onboarding and live-lookup gate | Not started | Linked account ID, verification, connection-state persistence, and fail-closed live lookup rules documented. | Real lab lookup, verification, or onboarding. |
| 10 | Read-only internal web proof | Not started | Internal-only view contract reviewed; synthetic data source defined. | Any web UI. |
| 11 | Human-review UI proof | Not started | Human-review workflow and no-autosend boundaries documented. | Any readiness, approval, or missing-info workflow UI. |
| 12 | External exchange and send gate | Not started | CaseProof lab exchange, missing-info send, status event, lab acceptance, email/SMS/portal messaging, and no-autosend rules documented separately. | Any send, accept, status-event, or external exchange behavior. |
| 13 | No-login/public-link contract | Not started | Short-lived scope, audit, expiry, and owner gate documented. | Public or unauthenticated links. |
| 14 | Attachment/photo contract | Not started | Storage, size, EXIF, retention, malware, download, and BAA posture documented. | Uploads, downloads, image/file handling. |
| 15 | AI runtime gate | Not started | Model call boundaries, payload minimization, retention, redaction, logging/audit proof, upstream-error redaction, and human review documented. | AI model calls or AI result storage. |
| 16 | Limited pilot gate | Not started | Owner GO, account/lab scope, rollback owner, support owner, and kill criteria documented. | Real pilot or production PHI use. |

## Promotion Rules

- A later gate cannot be implemented to compensate for an earlier missing gate.
- Runtime work must start disabled and fail closed.
- All CaseProof schemas must be explicit allowlists. Request bodies, responses, validation errors, audit metadata, and logs must reject or omit patient identifiers beyond approved display keys, notes, OCR, raw AI text, attachment bytes, URLs, public-link tokens, and credentialed values until a later PHI-reviewed gate approves them.
- Public/no-login links, attachments, AI calls, external lab exchange, and production PHI each require separate owner approval.
- Synthetic proof is not production approval.
- Human review remains required for packet readiness, routing decisions, missing-info drafts, AI observations, and production approval.
- A `seamless_exchange_candidate` routing decision is not authorization, send permission, lab acceptance, or production approval.

## Evidence Required Per Runtime Slice

Each future runtime slice should report:

- exact files changed;
- whether any route, migration, UI, auth, config, storage, upload, AI, sending, public link, lab lookup, or PHI behavior changed;
- default disabled behavior;
- route manifest details when routes are introduced: method, path, body class, required role, account scope, and disabled tests;
- test commands and results;
- sensitive-pattern scan results;
- disabled-route malformed and oversized request results when a route is introduced;
- audit/log non-echo evidence for PHI-risk payloads when persistence or routes are introduced;
- owner approval, if any, with scope and date;
- rollback and restore-drill impact, if schema or storage changes are touched.

## Explicit Non-Enablement

The existing pure platform modules may be imported by tests and future planning code, but they must not be used as authorization, routing, sending, production approval, or PHI handling until the relevant runtime gate has landed.
