# Shared-file register

Integration owner: **Claude Code T3 conductor (claude-opus-5-5)**, named by Tina 2026-11-25T21:07:43Z.

The integration owner records each shared-file claim here before a lane edits it, and records the release. Shared files are listed in `AGENTS.md` under "Parallel lanes". Clinic lanes go first; CaseProof waits for release.

## Active claims

| Paths | Lane / writer | Claimed (UTC) | Released (UTC) |
|---|---|---|---|
| `AGENTS.md`, `docs/lanes/` | Single writer: Claude Code (claude-opus-5-5), governance cutover | 2026-11-25 | 2026-11-25 (released with the governance commit; each lane file then belongs to its lane writer) |
| `sync-backend/src/config.ts`, `.github/workflows/web-sync-ci.yml` (plus Backend-lane `routes/sync.ts`, `db/migrate.ts`, `tests/cdlCaseSync.test.ts`) | Eddie (Grok bot), PR 173. **Not claimed beforehand**; recorded after the fact by the integration owner | none (merged 2026-11-26T15:25:28Z) | 2026-11-26T15:25:28Z (on merge) |
| `sync-backend/package-lock.json` | Backend lane: Claude Code (claude-opus-5-5), PR 158 lock-only port | 2026-11-26T15:55:05Z | |
| `.github/workflows/web-sync-ci.yml` | Backend lane: Claude Code (claude-opus-5-5), clinic CI gates in the `backend` job; the Web lane desk-loop step queues behind this | 2026-11-26T15:55:05Z | |
| `web/src/App.tsx`, `web/src/api/client.ts` | Web lane: claude-opus-5-5 delegated writer, Web batch 1 (outbox commit acknowledgement, Receive tracking isolation) | 2026-11-26T16:01:22Z | |

## Migration numbers

| Number | Holder | Status |
|---|---|---|
| 041, 042 | `eddie/improvement-release-bd83734` (`041_improvement_event_receipt_retention.sql`, `042_improvement_event_replay_keys.sql`) | On `main` since `200ba681` (PR 173), byte-identical to the release branch; preserve filenames, contents and checksums |
| 043+ | Allocated by the integration owner after checking the release branch, `main` and this table | Open |

## Combined candidate

| Candidate SHA | Recorded (UTC) | Required clinic checks | Result |
|---|---|---|---|
