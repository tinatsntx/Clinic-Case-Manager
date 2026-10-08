# CaseProof Current Implementation Inventory

Generated: 2026-10-06
Reviewed revision: `main` at `054fc6e1` (plus docs-only commit `63db6bb5`)
Author: Claude Code (`claude-opus-5-5`), read-only review plus one local synthetic bench run
Status: review document. No runtime, schema, iOS, deployment, or production change is made or implied.

This is the plain-language inventory the 2026-08 planning thread asked for and never received. It answers four questions: where CaseProof is, what works today, how it is coupled to production Clinic Case Manager (CCM), and what is still open. A structural review was done; a line-by-line audit of roughly 80,000 lines was not.

## 1. Where the code is

There is no separate CaseProof repository. CaseProof lives inside `tinatsntx/Clinic-Case-Manager` on `main`. It was built between 2026-06-18 and 2026-08-24; 773 commit messages mention it. Since 2026-09-01, 32 commits touched the iPhone app and 1 touched `web/` or `sync-backend/`, so CaseProof has been unchanged for about six weeks.

| Area | CaseProof-named files | Notes |
|---|---|---|
| `sync-backend/tests` | 176 | of 250 backend test files |
| `sync-backend/src` | 61 | platform contracts and stores, 6 route files, 21 of 38 migrations |
| `web/src` | 77 | CaseProof tab, Trial, Internal Synthetic Test, four-case vision review |
| `docs` | 140 | of 176 docs |
| `evaluation-only/caseproof-holdout` | 107 | 16 synthetic packets, 80 images, not reachable at runtime |
| `sync-backend/assets` | 22 | the 20 synthetic review images plus manifests |
| `ai-proxy/src` | 3 | synthetic-vision routes on the shared proxy |
| iOS `Sources/` | 2 references | UI-test launch flags and one enum value; no CaseProof feature code |

## 2. What works today

Verified on 2026-10-06 in the isolated local bench (`docs/caseproof-local-hard-test-guide.md`).

| Capability | Where | State | Verified how |
|---|---|---|---|
| Packet readiness checklist on a CDL case | CDL case detail, "Packet Readiness" | Works | Seeded crown case shows 8 tracked items present. A new synthetic crown with no tooth, shade, or return date shows "Incomplete, 3 required items missing". |
| Printable readiness cover sheet | CDL case detail | Present | Button visible; print output not exercised. |
| Synthetic Trial (create or join workspace, Setup, Review, Report-Back, Readout) | CaseProof, Trial | Works for operator role | Repo smoke script passed all 34 checks. Page opens for operator. |
| Internal Synthetic Test (two-person session) | CaseProof, Internal Synthetic Test | Works for operator role | Page opens for operator. Full two-person run not performed. |
| Four-case AI evidence review | CaseProof, Trial, as admin | Not verified | Needs a real provider key. With the disabled placeholder it shows "Vision runtime unavailable". |
| CaseProof accounts, lab directory, exchange drafts | Backend routes, Settings | Read-only scaffolding | Covered by the smoke script. No sending exists. |

The only path from real CCM data into CaseProof is the readiness checklist: `GET /v1/caseproof/cases/:caseId/readiness`, which runs `evaluateCasePacketReadiness` in `sync-backend/src/platform/casePacketReadiness.ts` over one CDL case record. It is read-only and viewer-role.

## 3. Findings from the first bench run

1. **The readiness checklist only checks typed fields.** Scan or impression, bite record, opposing model, preparation photo, and shade photo all show "Not tracked". These are the items that cause remakes. The AI evidence review inspects exactly these, but it runs only on 20 fixed synthetic images and has no connection to a CDL case.
2. **Case-type matching is word-based.** `resolveCaseProofTemplateKey` looks for the words crown, bridge, implant plus crown, partial, complete or full plus denture in the case type and product text. Anything else returns "Unsupported case type" with an empty checklist. Night guards, veneers, inlays, or a product named only by material fall through. Update 2026-10-08: the exact iPhone labels `RPD`, `Denture` and `Implant` now resolve when the product adds only neutral descriptors; `C/C`, `Denture + RPD Combo`, night guards, flippers, retainers and models remain unsupported.
3. **For an admin, the AI review replaces the Trial and the Internal Synthetic Test.** `CaseProofModulePage` renders the vision screen for both views whenever the vision flag is on and the role is admin. If the vision runtime is unavailable the admin reaches a dead end. The Home button "Run Internal Synthetic Test" therefore does not open that test for an admin. The older workflow is reachable only as operator. Fixed 2026-10-08: with the trial workspace on, the Internal Synthetic Test keeps its own flow for an admin, and the unavailable vision screen has a way back.
4. **The Trial page is hard to read.** The first screen carries more boundary statements than instructions. This matches the concern in the planning thread that the product explains its safety before its value.
5. **The create-case form posts to `/v1/ai/extract-case` and receives 404** when AI extraction is off. Harmless, but it is a failed request on every use.

## 4. Coupling to production CCM

Production is the iPhone app plus the hosted web stack described by `deploy/render/web-sync-phi-production.yaml`. Nothing below was changed. Items marked "Check" can only be confirmed in the hosting dashboard. The live backend runs commit `bd83734a` (2026-08-23) and the live web runs `63862417` (2026-08-24), read from their public status addresses on 2026-10-08.

| # | Coupling | Risk to CCM | Evidence |
|---|---|---|---|
| 1 | CaseProof ships inside the same backend and web bundles as CCM. | Any CaseProof change that is deployed redeploys production CCM code. `web/src/App.tsx` holds about 200 lines of CaseProof state. | `sync-backend/src/app.ts:467-506`, `web/src/App.tsx` |
| 2 | The production Blueprint sets `CASEPROOF_SYNTHETIC_VISION_DEMO_ENABLED=true` and points at the same AI proxy the iPhone uses for import fallback. | The proxy is one process with one provider key. Vision reviews have their own in-flight lock and do not block `/v1/cdl/extract-fields`, but they share memory, the event loop, provider quota, and billing. | `deploy/render/web-sync-phi-production.yaml:89-98`, `ai-proxy/src/server.js:483-520` |
| 3 | Live check on 2026-10-08 (public status addresses, nothing changed): the production backend has the vision flag **on**; the shared AI proxy has CaseProof vision and provider evaluation **off**. | The proxy the iPhone uses is not serving CaseProof today, so row 2 is a standing configuration risk rather than a live one. A live admin sees "Vision runtime unavailable". Status docs that call the vision runtime live are out of date. | `docs/caseproof-production-protection-checklist.md` |
| 4 | With the vision flag on, admin actions insert rows into `caseproof_accounts`, `caseproof_account_memberships`, and the two `caseproof_synthetic_vision_*` tables in the production database. | Writes stay in CaseProof-only tables and never touch CDL or patient tables. If migrations 018, 036, 037, 038 are not applied, those actions fail. **Check** which migrations production has. | `sync-backend/src/platform/caseProofPostgresSyntheticVisionObservationStore.ts` |
| 5 | Migrations are one strictly contiguous chain, 001 to 038, and 21 are CaseProof. | CCM cannot apply a later CCM migration without first applying every earlier CaseProof migration. | `sync-backend/src/db/migrate.ts:166-198` |
| 6 | Runtime startup does not reject `CASEPROOF_ACCOUNTS_ENABLED`, `CASEPROOF_LAB_DIRECTORY_ENABLED`, or `CASEPROOF_EXTERNAL_EXCHANGE_ENABLED` in production. Only the manual preflight script does. | A mistaken dashboard edit would not be stopped at boot. The synthetic trial flags are rejected at boot. | `sync-backend/src/config.ts:944-1056`, `scripts/web-sync-production-preflight.mjs:193-207` |
| 7 | The CaseProof tab is visible in production only to the admin role. | Low. Other roles do not see it. | `web/src/App.tsx:1341-1348` |
| 8 | The iPhone app contains no CaseProof feature code. Improvement-event upload is off in production. | None found. | `Sources/` search, `IMPROVEMENT_SYSTEM_ENABLED=false` |

What is solid: every synthetic trial flag is rejected at boot in production, CaseProof routes register only under their flags, and the local bench uses its own compose project, database volume, proxy, and loopback-only ports.

## 5. Not built

Real case intake into CaseProof, a dentist or clinic submission path, remake cause tracking and reports, any route from iPhone case photos or lab-card scans into CaseProof, sending or exchange with a lab, uploads, and any handling of real patient data. All are deliberately closed.

## 6. Disposition of unreconciled work

Recorded for the AGENTS.md rule that every dirty file, worktree, and branch has a disposition before a pilot. Nothing was deleted or merged.

| Item | State on 2026-10-06 | Disposition |
|---|---|---|
| `AGENTS.md`, `CHATGPT_CODEX_HANDOFF.md` working-tree edits | Committed as `63db6bb5`, docs only | Done. `stash@{0}` holds the same content and is kept. |
| `stash@{1}` | 14 files, small cleanups in web and backend, applies cleanly to `main` | Keep. Review later as its own change; it touches `cdlCaseSyncService.ts` and `labWorkLogImportService.ts`. |
| `codex/docs-bounded-improvement`, `codex/bounded-improvement-web`, `codex/m1-baseline-metadata` | 2 commits each, dated 2026-08-20, not on `main` by patch | Keep. Likely superseded by later `main` work on the same features; confirm before any delete. |
| `codex/iphone-improvement-foundation` | 5 commits, 52 files, dated 2026-08-20 | Keep. Same note. |
| Worktree `bounded-improvement-backend` | 17 staged, uncommitted files; differs slightly from the versions on `main` | Keep untouched. Owner decision needed. |
| Other worktrees (9 in total) | Clean | Keep. |
| `tmp/` | One CI log, ignored by git | Preserved. |

## 7. Suggested order of next work

1. Hard-test the bench with realistic synthetic cases and record findings (the guide has the steps).
2. Decide whether the vision demo should stay enabled on the production backend, given rows 2 to 4 above.
3. Fix finding 3 so an admin can reach the Internal Synthetic Test without a provider key.
4. Widen case-type matching from what the hard test shows the lab actually writes.
5. Only then consider connecting evidence review to a CDL case, which is the step that would make CaseProof work with CCM in the sense of the original product idea. That step needs its own plan and its own approval.
