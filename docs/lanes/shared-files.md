# Shared-file register

Integration owner: **Claude Code T3 conductor (claude-opus-5-5)**, named by Tina 2026-11-25T21:07:43Z.

The integration owner records each shared-file claim here before a lane edits it, and records the release. Shared files are listed in `AGENTS.md` under "Parallel lanes". Clinic lanes go first; CaseProof waits for release.

## Active claims

| Paths | Lane / writer | Claimed (UTC) | Released (UTC) |
|---|---|---|---|
| `AGENTS.md`, `docs/lanes/` | Single writer: Claude Code (claude-opus-5-5), governance cutover | 2026-11-25 | 2026-11-25 (released with the governance commit; each lane file then belongs to its lane writer) |
| `sync-backend/src/config.ts`, `.github/workflows/web-sync-ci.yml` (plus Backend-lane `routes/sync.ts`, `db/migrate.ts`, `tests/cdlCaseSync.test.ts`) | Eddie (Grok bot), PR 173. **Not claimed beforehand**; recorded after the fact by the integration owner | none (merged 2026-11-26T15:25:28Z) | 2026-11-26T15:25:28Z (on merge) |
| `sync-backend/package-lock.json` | Backend lane: Claude Code (claude-opus-5-5), PR 158 lock-only port | 2026-11-26T15:55:05Z | 2026-11-26T16:38:29Z (pushed as `c26329ef`) |
| `.github/workflows/web-sync-ci.yml` | Backend lane: Claude Code (claude-opus-5-5), clinic CI gates in the new `clinic-postgres` job; the Web lane desk-loop step may claim it next | 2026-11-26T15:55:05Z | 2026-11-26T16:38:29Z (pushed `71cf964f`, `86c912d0`, `6bf95d11`) |
| `web/src/App.tsx`, `web/src/api/client.ts` | Web lane: claude-opus-5-5 delegated writer, Web batch 1 (outbox commit acknowledgement, Receive tracking isolation) | 2026-11-26T16:01:22Z || 2026-11-27T02:48:32Z (pushed in 32e35b45 range) |
| `docs/web-sync/data-contract-v1.md` (sync contract doc) | Backend lane: claude-opus-5-5 delegated writer, archive/unarchive contract | 2026-11-26T16:38:58Z | 2026-11-26T18:31:25Z (pushed in 9e55dd7b range) |
| `.github/workflows/web-sync-ci.yml` (the `synthetic-staging` ledger count, 42 -> derived; and one added `clinic-postgres` step running the live archive transition test, scope widened by the integration owner) | Backend lane: claude-opus-5-5 delegated writer, migration 043 | 2026-11-26T16:39:10Z | 2026-11-26T18:31:25Z (pushed in 9e55dd7b range) |
| `sync-backend/src/platform/postgresImprovementStore.ts`, `sync-backend/tests/helpers/inMemoryImprovementStore.ts`, `sync-backend/tests/postgresImprovementStore.test.ts` (Backend-lane paths) | Eddie (Grok bot), PR 174. **Not claimed beforehand** while the Backend lane was claimed for archive work (no file overlap); recorded after the fact | none (merged 2026-11-26T17:43:52Z) | 2026-11-26T17:43:52Z (on merge) |
| `sync-backend/src/platform/postgresImprovementStore.ts`, `sync-backend/tests/helpers/inMemoryImprovementStore.ts`, `sync-backend/tests/improvementProofCluster.live.test.ts`, `sync-backend/tests/postgresImprovementStore.test.ts` (Backend-lane paths) | Eddie (Grok bot), PR 175. **Not claimed beforehand**; recorded after the fact | none (merged 2026-11-26T18:38:14Z) | 2026-11-26T18:38:14Z (on merge) |
| `.github/workflows/web-sync-ci.yml` (desk-loop step) | Web lane: claude-opus-5-5 delegated writer, Chrome desk-loop CI check | 2026-11-27T02:48:46Z || 2026-11-27T04:37:31Z (pushed in 477677b1 range) |
| `web/src/App.tsx` (improvement build-version line only) | Web lane: claude-opus-5-5 (conductor), desk-loop prerequisite fix | 2026-11-27T03:57:23Z || 2026-11-27T04:37:31Z (pushed in 477677b1 range) |
| `web/src/App.tsx`, `web/src/api/client.ts` | Web lane: claude-opus-5-5 delegated writer, archive UI | 2026-11-27T04:38:19Z || 2026-11-27T05:39:07Z (pushed in 6f23f031 range) |
| `docs/web-sync/data-contract-v1.md`, `.github/workflows/web-sync-ci.yml` (only if a step must change), `web/src/api/client.ts` and `web/src/App.tsx` (only if web archive reads must change) | Backend lane: gpt-6.2-sol delegated writer, admin-only archived case reads (Tina decision 2026-11-27). Only `docs/web-sync/data-contract-v1.md` and one web test (`web/src/test/outboxReplay.test.ts`) changed; the workflow, `App.tsx` and `client.ts` were not touched | 2026-11-27T06:40:00Z | 2026-11-27 (pushed as `68085584`, `7a84ac00`, `5f5427a7`; release `4f8913e5`) |
| `docs/web-sync/data-contract-v1.md`, `docs/web-sync/database-backup-restore-drill.md` | Backend lane: gpt-6.2-sol delegated writer, Stage 2 BE-02 (cursor reset and paging contract) | 2026-11-27T19:00:00Z | 2026-11-27 (pushed with BE-01/BE-02 series) |
| `web/src/App.tsx` | Web lane: gpt-6.2-sol delegated writer, Stage 2 WEB-01 (outbox scope key v2) then WEB-02 (reload re-verify) | 2026-11-27T19:00:00Z | 2026-11-27 (pushed with the WEB-01/WEB-02 series) |
| `scripts/check-ios-readiness.py`, `docs/staff/` (not in any lane table; assigned to the iPhone lane by the integration owner) | iPhone lane: gpt-6.2-sol delegated writer, Stage 2 IP-01 | 2026-11-27T19:00:00Z | 2026-11-27 (IP-01 pushed `93efbb8d`; lane keeps ownership of these paths) |
| `sync-backend/package.json` (one added `migrate:verify` script; `package-lock.json` must not change) | Backend lane: gpt-6.2-sol delegated writer, Stage 2 BE-01 review fix | 2026-11-27T20:30:00Z | 2026-11-27 (pushed with BE-01/BE-02 series) |
| `.github/workflows/web-sync-ci.yml` (replace the single live archive step with one shared `*Postgres.live.test.ts` step) | Backend lane: gpt-6.2-sol delegated writer, Stage 2 BE-03 | 2026-11-27T21:00:00Z | 2026-11-27 (pushed with the BE-03 series) |
| `web/src/App.tsx`, `web/src/api/client.ts` (`me()` AbortSignal only) | Web lane: gpt-6.2-sol delegated writer, Stage 2 WEB-03 plus review follow-ups | 2026-11-27T21:00:00Z | 2026-11-27 (pushed with WEB-03) |
| `web/src/App.tsx`, `web/src/api/client.ts` | Web lane: gpt-6.2-sol delegated writer, Stage 2 WEB-04a plus WEB-03 follow-ups | 2026-11-27T21:40:00Z | |

## Migration numbers

| Number | Holder | Status |
|---|---|---|
| 041, 042 | `eddie/improvement-release-bd83734` (`041_improvement_event_receipt_retention.sql`, `042_improvement_event_replay_keys.sql`) | On `main` since `200ba681` (PR 173), byte-identical to the release branch; preserve filenames, contents and checksums |
| 043 | Backend lane: archive/unarchive audit action (`043_cdl_case_archive_audit_actions.sql` or similar) | Used: `043_cdl_case_soft_restore_audit_action.sql`, on `main` since the 9e55dd7b range |
| 044 | Backend lane: Stage 2 BE-11 restore-safe sync feed (`044_sync_feed_epoch.sql`; the plan's provisional 046) | Allocated 2026-11-27T21:40:00Z |
| 045+ | Allocated by the integration owner after checking the release branch, `main` and this table | Open |

## Combined candidate

| Candidate SHA | Recorded (UTC) | Required clinic checks | Result |
|---|---|---|---|
| `6bf95d11` (Backend lane only; not yet the combined candidate) | 2026-11-26T16:38:29Z | Web Sync CI `clinic-postgres` (migration ledger, long-transaction case sync, runtime sensitive logs), `backend`, `web`, `security-scan`, `synthetic-staging` | All passed: [45859821751](https://github.com/tinatsntx/Clinic-Case-Manager/actions/runs/45859821751) |
| `1d716a44` (**combined candidate**: Stage 1 work plus admin-only archived case reads on the backend and admin-only phone delete on the iPhone; supersedes `147cb308`) | 2026-11-27T18:10:00Z | Web Sync CI all jobs incl. `clinic-postgres` and the Chrome desk loop on `4f8913e5` (only `Sources/`, `Tests/` and `docs/` changed between `4f8913e5` and `1d716a44`); iOS Tests unit and UI smoke on `1d716a44` | Web Sync CI passed: [46041963987](https://github.com/tinatsntx/Clinic-Case-Manager/actions/runs/46041963987). iOS passed: [46044229105](https://github.com/tinatsntx/Clinic-Case-Manager/actions/runs/46044229105), 1,254 unit (2 card-photo skips) and 26 UI tests, 0 failures (the previous run 46043995739 on `808a189a` failed to build; fixed in `1d716a44`). CI-verified, not device-verified. Server rollout to clinic phones waits for an iPhone build that includes `1d716a44` |
| `147cb308` (**combined candidate**: Stage 1 Backend, iPhone and Web work on `main`; supersedes `32e35b45`) | 2026-11-27T06:10:22Z | Web Sync CI all jobs incl. `clinic-postgres` and the Chrome desk loop on `6f23f031` (only `Sources/`, `UITests/` and `docs/` changed between `6f23f031` and `147cb308`); iOS Tests unit and UI smoke on `147cb308` | Web Sync CI passed: [45946403409](https://github.com/tinatsntx/Clinic-Case-Manager/actions/runs/45946403409). iOS passed: [45947559684](https://github.com/tinatsntx/Clinic-Case-Manager/actions/runs/45947559684), 1,242 unit (2 card-photo skips) and 26 UI tests, 0 failures. CI-verified, not device-verified |
| `32e35b45` (**combined candidate**: Backend, iPhone and Web Stage 1 work on `main`) | 2026-11-27T02:48:32Z | Web Sync CI all jobs on this SHA; iOS Tests on `20882d2f` (no iOS paths changed between `20882d2f` and `32e35b45`) | Web Sync CI passed: [45929909416](https://github.com/tinatsntx/Clinic-Case-Manager/actions/runs/45929909416). iOS passed: [45881668495](https://github.com/tinatsntx/Clinic-Case-Manager/actions/runs/45881668495) attempt 2 (attempt 1 failed only the intermittent Daily Doctor Reports UI hang). CI-verified, not device-verified |
| `9e55dd7b` (Backend lane; not yet the combined candidate) | 2026-11-26T18:31:25Z | Web Sync CI `backend`, `web`, `security-scan`, `clinic-postgres` (now incl. the live archive transition test), `synthetic-staging` | All passed: [45875736553](https://github.com/tinatsntx/Clinic-Case-Manager/actions/runs/45875736553) |
| `20882d2f` (iPhone lane; not yet the combined candidate) | 2026-11-27T00:44:35Z | iOS Tests unit and UI smoke on the self-hosted Mac | Passed on rerun: [45881668495](https://github.com/tinatsntx/Clinic-Case-Manager/actions/runs/45881668495) attempt 2. Attempt 1: 1,214 unit pass, 20/21 UI, failure was the intermittent Daily Doctor Reports hang. CI-verified, not device-verified |
| `1b090a32` (iPhone lane; not yet the combined candidate) | 2026-11-26 | iOS Tests unit and UI smoke on the self-hosted Mac | Passed: [45871015254](https://github.com/tinatsntx/Clinic-Case-Manager/actions/runs/45871015254). 1,202 unit and 21 UI tests, 0 failures, 2 card-photo skips (no fictional card photos yet). CI-verified, not device-verified |

Required clinic checks (recorded by the integration owner; GitHub enforces no required checks on `main` today): Web Sync CI jobs `backend`, `web`, `security-scan` and `clinic-postgres`, the `Exercise clinic desk loop in Chrome` step in `synthetic-staging`, and iOS Tests unit and UI smoke on the self-hosted Mac. CaseProof trial checks stay in `synthetic-staging`.
