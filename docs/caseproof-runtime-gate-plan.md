# CaseProof Runtime Gate Plan

Generated: 2026-06-18
Updated: 2026-06-20

Status: Phase 1 account schema, disabled account runtime gate, schema-only lab-directory migration, disabled lab-directory runtime flag, one approved disabled read-only account-scope route, one approved read-only Settings account-scope display, one approved read-only Postgres lab-directory store, one approved disabled internal lab-directory route pair, one approved read-only Settings lab-directory display, test-only synthetic lab-directory acceptance smoke proof, Settings-only synthetic human-review UI proof, pure public-link contract, pure attachment/photo contract, pure AI runtime gate, pure limited pilot gate, docs-only verified-lab onboarding/live-lookup planning, docs-only external exchange/send planning, pure external exchange/send non-dispatch contract, disabled external exchange/send runtime flag scaffold, docs-only external exchange/send route-manifest and disabled-route planning, pure external exchange/send route-policy contract, docs-only account-scoped authorization design, docs-only future schema migration design, and docs-only production migration execution design. No account switching UI, auth integration changes, account-scoped authorization runtime enforcement, additional SQL migrations, production migration runs, public link issuance or redemption, sending, uploads, storage seams, account writes, runtime writes, AI execution, live lab lookup/onboarding, verified-lab runtime onboarding, external exchange runtime, production flag enablement, pilot start, or production PHI behavior are enabled by this document.

## Purpose

The pure CaseProof platform contracts are complete enough to describe future behavior, but runtime work needs separate gates before it can touch account persistence, schema, routing, public links, attachments, AI review, or PHI-bearing workflows.

This plan defines the next ladder and the evidence required as each step lands. Tina has given standing approval to keep moving through runtime slices, so this plan must not be used as an idle/wait gate.

## Runtime Gate Ladder

Later runtime gates below remain **not started** except for the explicitly approved read-only account-scope endpoint and Settings display, schema-only lab-directory migration, disabled lab-directory runtime flag, read-only Postgres lab-directory store, disabled internal lab-directory routes, read-only Settings lab-directory display, test-only synthetic lab-directory acceptance smoke proof, Settings-only synthetic human-review UI proof, pure public-link contract, pure attachment/photo contract, pure AI runtime gate, pure limited pilot gate, docs-only verified-lab onboarding/live-lookup planning, docs-only external exchange/send planning, pure external exchange/send non-dispatch contract, disabled external exchange/send runtime flag scaffold, docs-only external exchange/send route-manifest and disabled-route planning, pure external exchange/send route-policy contract, docs/static-only authorization, future schema migration, and production migration execution design.

| Order | Gate | Status | Required evidence before implementation | Blocks |
|---:|---|---|---|---|
| 1 | Account isolation persistence design | Started narrowly: contracts, Phase 1 schema, and read-only active account-scope listing exist; account writes not started. | `docs/caseproof-account-persistence-plan.md` reviewed; VA/commercial/demo/lab separation documented. | Scoped account writes and case authorization. |
| 2 | Auth and account-scoped authorization design | Complete as docs/static guard only in `docs/caseproof-account-scoped-authorization-plan.md`; account-scoped authorization runtime enforcement not started. | OIDC claim mapping, membership/role matrix, spoofed-header rejection, platform-admin scope, and account-scoped authorization documented. | Any account-scoped case web view, platform-admin surface, or account-scoped case access. |
| 3 | Schema-only migration design | Complete as docs/static guard only in `docs/caseproof-future-schema-migration-plan.md`; no later SQL migration is approved. | `docs/caseproof-schema-migration-plan.md` and `docs/caseproof-future-schema-migration-plan.md` reviewed; rollback and restore-drill impacts documented. | Later SQL migrations, storage seams, seeds. |
| 4 | Production migration execution design | Complete as docs/static guard only in `docs/caseproof-production-migration-execution-plan.md`; no production migration run is approved. | One-off deploy-window policy, steady-state `RUN_MIGRATIONS_ON_START=false`, restore-drill count checks, rollback, and explicit production approval documented. | Any production migration run. |
| 5 | Feature-flag and config design | Started: `CASEPROOF_ACCOUNTS_ENABLED`, `CASEPROOF_LAB_DIRECTORY_ENABLED=false`, and `CASEPROOF_EXTERNAL_EXCHANGE_ENABLED=false` implemented default false. | Owner-approved naming and default-false behavior recorded. | Additional runtime flag checks beyond approved scaffolds. |
| 6 | Production preflight additions | Started: `CASEPROOF_ACCOUNTS_ENABLED`, `CASEPROOF_LAB_DIRECTORY_ENABLED`, and `CASEPROOF_EXTERNAL_EXCHANGE_ENABLED` required false. | `docs/caseproof-production-gates-plan.md` reviewed; required-false policy documented. | Additional production preflight code changes. |
| 7 | PHI gate additions | Started: `CASEPROOF_ACCOUNTS_ENABLED`, `CASEPROOF_LAB_DIRECTORY_ENABLED`, and `CASEPROOF_EXTERNAL_EXCHANGE_ENABLED` required false. | PHI gate policy reviewed; no owner PHI GO assumed. | Additional PHI production gate code changes. |
| 8 | Route manifest and disabled-route proof | Started narrowly: `GET /v1/caseproof/account-scopes`, `GET /v1/caseproof/lab-directory`, and `GET /v1/caseproof/lab-directory/:entryId` only are implemented; external exchange/send route-manifest planning is docs/static only in `docs/caseproof-external-exchange-send-route-manifest-plan.md`, and the external exchange/send route-policy contract is pure/unwired in `sync-backend/src/platform/caseProofExternalExchangeRoutePolicy.ts`. Implemented routes remain disabled 404-before-auth and response-minimized. | Exact method/path/body class, role, account scope, and disabled 404-before-parse tests documented for every route. External exchange/send route candidates remain unregistered until a later slice. | Any additional backend route registration. |
| 9 | Verified-lab onboarding and live-lookup gate | Complete as docs/static guard only in `docs/caseproof-verified-lab-onboarding-live-lookup-plan.md`; no live lookup, onboarding, verification, route, UI, write, send, exchange, production flag, or PHI behavior is implemented. | Linked account ID, verification, connection-state persistence, fail-closed live lookup rules, owner review fields, and no-runtime guard documented. | Real lab lookup, verification, or onboarding. |
| 10 | Read-only internal web proof | Started narrowly: Settings displays backend-returned account scopes and the approved read-only lab-directory display. | `docs/caseproof-web-account-scope-display-plan.md`, `docs/caseproof-web-account-scope-display-owner-review.md`, and `docs/caseproof-lab-directory-web-display-plan.md` record the approved read-only display contracts and synthetic/minimized proof. | Account switching UI, active account state, case authorization, lab exchange, writes, production enablement, PHI behavior, or any additional web UI. |
| 11 | Human-review UI proof | Complete as Settings-only synthetic local-state proof; no backend, route, storage, send, exchange, AI, upload, public link, or PHI behavior. | Human-review workflow and no-autosend boundaries documented. | Any readiness, approval, or missing-info workflow UI beyond the approved Settings proof. |
| 12 | External exchange and send gate | Complete through docs/static guard, pure non-dispatch contract in `sync-backend/src/platform/caseProofExternalExchangeSendContract.ts`, disabled `CASEPROOF_EXTERNAL_EXCHANGE_ENABLED=false` scaffold, docs/static route-manifest/disabled-route planning, and pure route-policy contract in `sync-backend/src/platform/caseProofExternalExchangeRoutePolicy.ts`. The route manifest names future draft candidates only; no send, exchange, lab acceptance, status event, route, UI, write, public link, attachment, AI, pilot, production flag enablement, or PHI behavior is implemented. | CaseProof lab exchange, missing-info send, status event, lab acceptance, email/SMS/portal messaging, no-autosend rules, owner review fields, minimized packet-review/verified-lab lookup inputs, false operational switches, required-false flag posture, route manifest, disabled-before-parse proof, route-policy contract, and no-runtime guard documented separately. | Any send, accept, status-event, external exchange behavior, route consumer, or flag enablement. |
| 13 | No-login/public-link contract | Complete as pure contract in `sync-backend/src/platform/caseProofPublicLinkContract.ts` and `docs/caseproof-public-link-contract.md`; no public access or link issuance. | Short-lived scope, audit, expiry, and protected-boundary behavior documented. | Public or unauthenticated link issuance, redemption, persistence, routes, UI, or tokens. |
| 14 | Attachment/photo contract | Complete as pure contract in `sync-backend/src/platform/caseProofAttachmentPhotoContract.ts` and `docs/caseproof-attachment-photo-contract.md`; no upload, download, storage, preview, or PHI behavior. | Storage, size, EXIF, retention, malware, download, and BAA posture documented. | Uploads, downloads, image/file handling. |
| 15 | AI runtime gate | Complete as pure gate in `sync-backend/src/platform/caseProofAiRuntimeGate.ts` and `docs/caseproof-ai-runtime-gate.md`; no model invocation, route, prompt storage, response storage, result storage, UI, production enablement, or PHI behavior. | Model call boundaries, payload minimization, retention, redaction, logging/audit proof, upstream-error redaction, and human review documented. | AI model calls or AI result storage. |
| 16 | Limited pilot gate | Complete as pure gate in `sync-backend/src/platform/caseProofLimitedPilotGate.ts` and `docs/caseproof-limited-pilot-gate.md`; no pilot start, PHI entry, route, flag, write, UI, lab exchange, send, upload/storage, AI call, or public link behavior. | Owner GO, account/lab scope, rollback owner, support owner, and kill criteria documented. | Real pilot or production PHI use. |

## Promotion Rules

- A later gate cannot be implemented to compensate for an earlier missing gate.
- Runtime work must start disabled and fail closed.
- All CaseProof schemas must be explicit allowlists. Request bodies, responses, validation errors, audit metadata, and logs must reject or omit patient identifiers beyond approved display keys, notes, OCR, raw AI text, attachment bytes, URLs, public-link tokens, and credentialed values until a later PHI-reviewed gate approves them.
- Public/no-login links, attachments, AI calls, external lab exchange, and production PHI each require separate tracked slices with documented safety posture and verification.
- Synthetic proof is not production approval.
- CaseProof lab-directory synthetic smoke checks are implemented as test-only proof, without production enablement, writes, lab exchange, public links, uploads/storage, AI/model calls, or PHI behavior.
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
- standing approval or operational approval details, if relevant, with scope and date;
- rollback and restore-drill impact, if schema or storage changes are touched.

## Explicit Non-Enablement

The existing pure platform modules may be imported by tests and future planning code, but they must not be used as authorization, routing, sending, production approval, or PHI handling until the relevant runtime gate has landed.
